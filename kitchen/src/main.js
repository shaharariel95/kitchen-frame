import '@fontsource/fredoka/latin-400.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/fredoka/hebrew-400.css';
import '@fontsource/fredoka/hebrew-600.css';
import '@fontsource/fredoka/hebrew-700.css';
import '@fontsource/playpen-sans-hebrew/latin-400.css';
import '@fontsource/playpen-sans-hebrew/latin-600.css';
import '@fontsource/playpen-sans-hebrew/hebrew-400.css';
import '@fontsource/playpen-sans-hebrew/hebrew-600.css';
import '@fontsource/playpen-sans-hebrew/latin-700.css';
import '@fontsource/playpen-sans-hebrew/hebrew-700.css';
import './styles/tokens.css';
import './styles/fridge.css';
import { startWeather } from './ui/weather-view.js';
import { createPhotoDeck, BIRTH, thenAndNow } from './photos.js';
import { startPhotos } from './ui/photo-view.js';
import { loadSettings, onSettingsChange } from './settings.js';
import { createIdle } from './idle.js';
import { isClockValid, isNight, birthdayToday } from './time.js';
import { startClock } from './ui/clock-view.js';
import recipes from './recipes.js';
import { createTicks } from './ticks.js';
import { startRecipes } from './ui/recipe-view.js';
import { startSettings } from './ui/settings-view.js';
import { startTimer } from './ui/timer-view.js';
import { startShopping } from './ui/shopping-view.js';
import { HEART_SVG } from './icons.js';
import { brightnessFor, createBrightness } from './brightness.js';

const MOON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';

const GEAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="3.2"/>' +
  '<path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>';

// Dev only: forward ?fake=... from the page URL to the fake API (e.g. ?fake=down).
const FAKE = import.meta.env.DEV ? new URLSearchParams(location.search).get('fake') : null;
// Every page request gives up after 40 s, so a hung request can't stall the photo or weather loops.
// (The kiosk's weather fetch itself times out after ~25 s.)
const apiFetch = (url) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 40 * 1000);
  const full = FAKE ? `${url}${url.includes('?') ? '&' : '?'}fake=${encodeURIComponent(FAKE)}` : url;
  return window.fetch(full, { signal: ctl.signal }).finally(() => clearTimeout(timer));
};

// Dev/debug: ?debugTimers=1 starts the screensaver after 10 s, ?night=1 / ?night=0 forces night / day.
const PARAMS = new URLSearchParams(location.search);
const DEBUG_TIMERS = PARAMS.get('debugTimers') === '1';
const FORCE_NIGHT = PARAMS.has('night') ? PARAMS.get('night') === '1' : null;
const saverMs = (s) => (DEBUG_TIMERS ? 10 * 1000 : s.screensaverMin * 60 * 1000);
// Dev: ?clock=1970 keeps the clock a frame has after a power cut, before network time.
const CLOCK_1970 = import.meta.env.DEV && PARAMS.get('clock') === '1970';
const now = () => (CLOCK_1970 ? new Date(1970, 0, 1, 2, 0) : new Date());

export function mount(root) {
  root.innerHTML =
    '<div class="handle"></div>' +
    '<div id="clock"></div>' +
    '<div id="now" role="button" aria-label="התחזית לימים הקרובים"></div>' +
    '<div id="weather"></div>' +
    '<div id="sticky" hidden></div>' +
    '<div id="days" hidden></div>' +
    '<div id="daynote" hidden></div>' +
    '<div id="photo"><img class="backdrop" alt=""><div class="pin"></div><div class="frame"></div>' +
    '<div class="capbox"><button class="heart" type="button" aria-label="תמונה אהובה" hidden>' + HEART_SVG + '</button><div class="caption"></div></div></div>' +
    `<button id="gear" class="side-magnet" type="button" aria-label="הגדרות" data-label="הגדרות">${GEAR_SVG}</button>` +
    '<button id="timer" type="button" aria-label="טיימר" data-label="טיימר"></button>' +
    '<button id="shop" class="side-magnet" type="button" aria-label="רשימת קניות" data-label="קניות"></button>' +
    '<button id="shake" class="side-magnet" type="button" aria-label="מתכון השייק" data-label="שייק"></button>' +
    `<button id="dark" class="side-magnet" type="button" aria-label="כיבוי מסך">${MOON_SVG}</button>` +
    '<div id="saverwx"></div>' +
    '<div id="blackout" hidden></div>' +
    '<div id="overlay" hidden></div>';
  const weather = startWeather(root.querySelector('#weather'), root.querySelector('#sticky'), {
    fetch: apiFetch, overlayEl: root.querySelector('#overlay'), daysEl: root.querySelector('#days'), dayEl: root.querySelector('#daynote'), nowEl: root.querySelector('#now'),
    saverEl: root.querySelector('#saverwx'), now,
  });
  const ticks = createTicks({ now: () => new Date(), nightEnd: () => loadSettings().nightEnd });
  const newDay = ticks.resetIfNewDay(); // before the first render; the clock checks again every second
  const recipeView = startRecipes(root.querySelector('#shake'), root.querySelector('#overlay'), { recipes, ticks });
  if (newDay) recipeView.newDay(); // booted on a new morning: normal portion, next smoothie
  const photoDeck = createPhotoDeck({ fetch: apiFetch, order: () => loadSettings().photoOrder });
  const photos = startPhotos(root.querySelector('#photo'), {
    deck: photoDeck, settings: loadSettings(), onPair: (up) => document.body.classList.toggle('pair', up),
    onLayout: (layout) => document.body.classList.toggle('land', layout === 'land'),
  });
  startSettings(root.querySelector('#gear'), root.querySelector('#overlay'), { photoCount: () => photoDeck.size() });
  // Each morning the ticks clear and the card moves on to the next smoothie.
  startClock(root.querySelector('#clock'), {
    ticks, onNewDay: recipeView.newDay, forceNight: FORCE_NIGHT, now,
    // never reload in the middle of a timer or an open card
    canReload: () => root.querySelector('#overlay').hidden && !root.querySelector('#timer.running'),
  });

  const body = document.body;
  // First wake of the morning: a short "good morning" card with the day and the smoothie of the day.
  function greetMorning() {
    const t = new Date();
    const s = loadSettings();
    if (!isClockValid(t) || isNight(t, s.nightStart, s.nightEnd) || t.getHours() >= 11) return;
    const day = t.toDateString();
    try { if (localStorage.getItem('kitchen.greet.v1') === day) return; localStorage.setItem('kitchen.greet.v1', day); } catch (e) { return; }
    const ov = root.querySelector('#overlay');
    if (!ov.hidden) return;
    const r = recipeView.current();
    const turns = birthdayToday(BIRTH, t);
    const bday = turns ? `<p class="greet-line greet-bday">יום הולדת שמח! היום היא בת ${turns === 1 ? 'שנה' : turns === 2 ? 'שנתיים' : turns}</p>` : '';
    ov.innerHTML = '<div class="steps-card greet-card"><p class="greet-hello">בוקר טוב!</p>' + bday +
      `<p class="greet-line">${weather.summary()}</p>` +
      `<p class="greet-line">השייק של היום: ${r ? r.title : ''}</p>` +
      '<div class="steps-nav"><button class="next ok" type="button">יאללה</button></div></div>';
    ov.querySelector('.ok').addEventListener('click', () => { ov.hidden = true; ov.innerHTML = ''; });
    ov.hidden = false;
  }
  // Once a day, the first screensaver after 10:00 by day opens with "then and now" (?thenNow=1: every time).
  function maybeThenAndNow() {
    const t = new Date();
    const force = PARAMS.get('thenNow') === '1';
    if (!isClockValid(t) || body.classList.contains('night') || (!force && t.getHours() < 10)) return;
    const day = t.toDateString();
    try { if (!force && localStorage.getItem('kitchen.thenNow.v1') === day) return; } catch (e) { return; }
    const p = thenAndNow(photoDeck.all(), t);
    if (!p) return;
    try { localStorage.setItem('kitchen.thenNow.v1', day); } catch (e) { /* shown anyway */ }
    photos.showPair(p);
  }
  let lastTouchAt = Date.now();
  // Backlight: dim at night (kiosk /api/screen?brightness=N), full for the night light and after a
  // wake from the blackout. Called whenever one of those changes.
  let woke = false;
  const backlight = createBrightness((n) => apiFetch(`/api/screen?brightness=${n}`).then((r) => { if (!r.ok) throw new Error('screen ' + r.status); }));
  function dim() {
    const ov = root.querySelector('#overlay');
    backlight.update(brightnessFor({
      night: body.classList.contains('night'),
      nightLight: !!ov && ov.classList.contains('light'),
      woke,
      level: loadSettings().nightBrightness,
    }));
  }
  const idle = createIdle({
    delayMs: saverMs(loadSettings()),
    onSleep: () => { body.classList.add('saver'); woke = false; dim(); maybeThenAndNow(); },
    onWake: () => { body.classList.remove('saver'); photos.endPair(); greetMorning(); },
  });
  onSettingsChange((s) => idle.setDelay(saverMs(s)));
  body.dataset.door = loadSettings().door;
  onSettingsChange((s) => { body.dataset.door = s.door; });
  startTimer(root.querySelector('#timer'), root.querySelector('#overlay'), { onAlarm: () => { screenOn(); idle.wake(); } });
  startShopping(root.querySelector('#shop'), root.querySelector('#overlay'), { recipes });
  const overlay = root.querySelector('#overlay');
  // Screen off: black page + backlight off (kiosk /api/screen). Any touch, the end of night,
  // or a finished timer turns it back on.
  const blackout = root.querySelector('#blackout');
  const screenOn = () => {
    if (blackout.hidden) return;
    blackout.hidden = true;
    woke = true; // full brightness until the screensaver comes back
    apiFetch('/api/screen?state=on').catch(() => {}).then(dim);
  };
  root.querySelector('#dark').addEventListener('click', () => {
    if (!overlay.hidden) return;
    blackout.hidden = false;
    apiFetch('/api/screen?state=off').catch(() => {});
  });
  let wasNight = body.classList.contains('night');
  setInterval(() => {
    const night = body.classList.contains('night');
    if (wasNight && !night) { screenOn(); woke = false; } // morning
    wasNight = night;
    dim();
  }, 30 * 1000);
  onSettingsChange(dim);
  dim(); // also after a restart or reboot in the night
  // Night light: at night, tapping the clock fills the screen with a soft warm light until tapped.
  root.querySelector('#clock').addEventListener('click', () => {
    if (!body.classList.contains('night') || body.classList.contains('saver') || !overlay.hidden) return;
    overlay.classList.add('light');
    const clockEl = root.querySelector('#clock');
    const fill = () => {
      const l = overlay.querySelector('.nightlight');
      if (l) l.innerHTML = `<span class="nl-time">${clockEl.firstChild ? clockEl.firstChild.textContent : ''}</span>` +
        `<span class="nl-temp">${clockEl.dataset.temp || ''}</span>`;
    };
    overlay.innerHTML = '<div class="nightlight"></div>';
    fill();
    const tick = setInterval(fill, 20 * 1000);
    overlay.hidden = false;
    dim();
    overlay.addEventListener('click', function off() {
      overlay.removeEventListener('click', off);
      clearInterval(tick);
      overlay.classList.remove('light');
      overlay.hidden = true;
      overlay.innerHTML = '';
      dim();
    });
  });
  // A card left open closes itself after 2 quiet minutes; the recipe and its steps after 10 (messy
  // hands mid-recipe). Never the timer alarm or the night light.
  setInterval(() => {
    const quiet = overlay.querySelector('.recipe-card, .steps-text') ? 10 * 60 * 1000 : 2 * 60 * 1000;
    if (!overlay.hidden && !overlay.querySelector('.stop, .nightlight') && Date.now() - lastTouchAt > quiet) {
      overlay.hidden = true;
      overlay.innerHTML = '';
    }
  }, 10 * 1000);
  // A plain tap on the photo (not a swipe) goes straight to the full-screen photos.
  const photoEl = root.querySelector('#photo');
  let down = null;
  photoEl.addEventListener('pointerdown', (e) => { down = e.target.closest('.heart') ? null : { x: e.clientX, y: e.clientY, t: Date.now() }; });
  let tapOk = false;
  photoEl.addEventListener('pointerup', (e) => {
    const still = down && Math.abs(e.clientX - down.x) < 12 && Math.abs(e.clientY - down.y) < 12;
    tapOk = still && Date.now() - down.t < 700;
    if (still && !tapOk) photos.togglePin(); // long-press: keep this photo
    down = null;
  });
  // The screensaver opens on the finished click, so the same tap can't also hit the big
  // screensaver clock that appears under the finger.
  photoEl.addEventListener('click', () => {
    if (tapOk && root.querySelector('#overlay').hidden) idle.sleepNow();
    tapOk = false;
  });
  setInterval(() => idle.tick(), 1000);
  // Capture phase: a touch that only wakes the screensaver never reaches the page,
  // and neither does the click the browser fires right after it.
  let swallowUntil = 0;
  const onStart = (e) => {
    lastTouchAt = Date.now();
    if (!blackout.hidden) { // screen is off: this touch only turns it back on
      screenOn();
      idle.wake();
      swallowUntil = Date.now() + 700;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (idle.touch(e) || Date.now() < swallowUntil) {
      swallowUntil = Date.now() + 700;
      e.preventDefault();
      e.stopPropagation();
    }
  };
  // Only real touches: the WebView's compatibility mousedown arrives after a tap has ended and
  // would wake the screensaver that the tap just opened.
  for (const type of ['pointerdown', 'touchstart']) document.addEventListener(type, onStart, { capture: true, passive: false });
  document.addEventListener('click', (e) => {
    if (Date.now() < swallowUntil) { e.preventDefault(); e.stopPropagation(); }
  }, { capture: true });
  return { ticks };
}

const app = document.getElementById('app');
if (app) mount(app);
