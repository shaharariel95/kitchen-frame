import { fetchWeather, hoursFrom, rainAlert, daysFrom, dayHint, sunEvents, bestTimeOut } from '../weather.js';
import { iconFor, UMBRELLA_SVG, SUN_SMALL_SVG } from '../icons.js';
import { LOCATION } from '../config.js';
import { isClockValid, formatHebrewCalendar } from '../time.js';
import { holidayNote } from '../holidays.js';

const REFRESH_MS = 10 * 60 * 1000;
const RETRY_FIRST_MS = 15 * 1000;
const RETRY_MAX_MS = 10 * 60 * 1000;
const MAGNETS = 8; // visible at once
const HOURS = 24; // the row scrolls sideways through the next day

const pad2 = (n) => String(n).padStart(2, '0');

function placeholders() {
  return Array.from({ length: MAGNETS }, (_, i) =>
    `<div class="magnet${i === 0 ? ' now' : ''}"><span>\u2014</span><b>\u2014</b></div>`).join('');
}

// Each magnet fills from the bottom up to its rain chance (from 10%); the number shows from 30%.
// Sunrise/sunset markers sit between the hours they fall in and don't count as magnets.
function magnetsHtml(hours, events = []) {
  const items = [];
  hours.forEach((h, i) => {
    const level = h.pop >= 10 ? `<i class="level" style="height:${Math.min(100, h.pop)}%"></i>` : '';
    items.push(`<div class="magnet${i === 0 ? ' now' : ''}${h.pop >= 30 ? ' has-pop' : ''}">${level}<span>${h.label}</span>${iconFor(h.code, h.isDay)}<b>${h.temp}\u00b0</b>${h.pop >= 30 ? `<i class="pop">${h.pop}%</i>` : ''}</div>`);
    for (const e of events) {
      if (e.after === i) items.push(`<div class="sun-mark ${e.type}">${SUN_SMALL_SVG}<span>${e.type === 'sunset' ? 'שקיעה' : 'זריחה'}</span><b>${e.label}</b></div>`);
    }
  });
  for (let n = hours.length; n < MAGNETS; n++) items.push('<div class="magnet"><span>\u2014</span><b>\u2014</b></div>');
  return items.join('');
}

// "הכי טוב לצאת: 10:00–13:00" ("עכשיו" when the stretch starts in the current hour), or ''.
function bestText(forecast, t) {
  const b = bestTimeOut(forecast, t);
  if (!b) return '';
  const from = b.start.getHours() === t.getHours() ? 'עכשיו' : `${pad2(b.start.getHours())}:00`;
  return `הכי טוב לצאת: ${from}–${pad2(b.end.getHours())}:00`;
}

export function agoText(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  return min >= 60 ? `עודכן לפני ${Math.round(min / 60)} שע׳` : `עודכן לפני ${min} דק׳`;
}

// Renders the hourly magnets into `el` and the rain note into `stickyEl`; refreshes every 10 min.
const deg = (v) => (v === null ? '—' : `${Math.round(v)}°`);

// The next days as one big index card in overlayEl (same card as the recipe steps).
function openDays(overlayEl, days) {
  const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };
  overlayEl.innerHTML =
    '<div class="steps-card days-card"><button class="close" type="button">סגירה</button>' +
    '<p class="steps-title">התחזית לימים הקרובים</p>' +
    (days[0].sunrise ? `<p class="steps-count">זריחה ${days[0].sunrise}, שקיעה ${days[0].sunset}</p>` : '') +
    '<div class="days">' +
    days.map((d) =>
      `<div class="day${d.dow >= 5 ? ' weekend' : ''}"><span class="day-name">${d.label}<small>${d.date}</small></span>` +
      `${d.code === null ? '' : iconFor(d.code, true)}` +
      `<span class="day-temp"><b>${deg(d.max)}</b> ${deg(d.min)}</span>` +
      `<span class="day-rain">${d.pop === null ? '' : `גשם ${d.pop}%`}</span>` +
      `<span class="day-uv">${d.uv !== null && d.uv >= 6 ? `UV ${Math.round(d.uv)}` : ''}</span></div>`).join('') +
    '</div></div>';
  overlayEl.querySelector('.close').addEventListener('click', close);
  overlayEl.hidden = false;
}

export function startWeather(el, stickyEl, { fetch = window.fetch.bind(window), now = () => new Date(), overlayEl = null } = {}) {
  let timer = null;
  let stopped = false;
  let failures = 0;
  let last = null; // last good payload
  let lastStale = false;
  let scrolledAt = 0;
  let summaryText = '';

  function note(text) {
    stickyEl.innerHTML = `<span>${text}</span>`;
    stickyEl.classList.toggle('long', text.length > 14);
    stickyEl.hidden = false;
  }

  function render(stale) {
    const t = now();
    lastStale = stale;
    if (!last || !isClockValid(t)) { // nothing yet, or the 1970 clock before network time
      el.innerHTML = `<div class="magnets">${placeholders()}</div>`;
      const hol = isClockValid(t) ? holidayNote(t) : '';
      if (hol) note(hol); else stickyEl.hidden = true;
      return;
    }
    const hours = hoursFrom(last.forecast, t, HOURS);
    const days = daysFrom(last.forecast, t);
    // In the evening the label looks ahead to tomorrow.
    const evening = t.getHours() >= 17 && days[1];
    const d = evening ? days[1] : days[0];
    const rangeText = d && d.min !== null && d.max !== null
      ? `${evening ? 'מחר' : 'היום'} ${Math.round(d.min)}°–${Math.round(d.max)}°${evening && d.pop >= 50 ? `, גשם ${d.pop}%` : ''}` : '';
    const range = `<span class="range">${rangeText}</span>`;
    summaryText = rangeText;
    // The screensaver clock shows the current temperature next to it.
    const clockEl = document.getElementById('clock');
    if (clockEl && hours[0]) clockEl.dataset.temp = `${hours[0].temp}°`;
    const ago = stale ? `<span class="updated">${agoText(t.getTime() - last.fetchedAt)}</span>` : '';
    // Keep the user's sideways scroll while they are using it; drift back to "now" after 30 s.
    const prev = el.querySelector('.magnets');
    const keep = prev && Date.now() - scrolledAt < 30000 ? prev.scrollLeft : 0;
    el.innerHTML = `<div class="magnets">${hours.length ? magnetsHtml(hours, sunEvents(last.forecast, t, hours)) : placeholders()}</div><div class="meta">${range}<span class="hdate">${formatHebrewCalendar(t)}</span>${ago}</div>`;
    const row = el.querySelector('.magnets');
    row.scrollLeft = keep;
    row.addEventListener('scroll', () => { scrolledAt = Date.now(); }, { passive: true });
    const rain = rainAlert(last.forecast, t);
    const hint = dayHint(last.forecast, t);
    const best = bestText(last.forecast, t);
    const sun = days[0] && days[0].sunset ? days[0].sunset.split(':') : null;
    const hol = holidayNote(t, sun ? new Date(t.getFullYear(), t.getMonth(), t.getDate(), +sun[0], +sun[1]) : null);
    // Rain first, then the best time to go out, then a holiday, then the dressing hint.
    if (rain) {
      const text = rain.getHours() === t.getHours() ? 'יורד גשם עכשיו' : `גשם מ־${pad2(rain.getHours())}:00`;
      stickyEl.innerHTML = `${UMBRELLA_SVG}<span>${text}</span>`;
      stickyEl.classList.toggle('long', text.length > 14);
      stickyEl.hidden = false;
    } else if (best) {
      const [label, range] = best.split(': ');
      stickyEl.innerHTML = `<span>${label}<br><b dir="ltr">${range}</b></span>`;
      stickyEl.classList.add('long');
      stickyEl.hidden = false;
    } else if (hol) {
      note(hol);
    } else if (hint) {
      note(hint);
    } else {
      stickyEl.hidden = true;
    }
  }

  async function tick() {
    let delay = RETRY_FIRST_MS;
    try {
      const data = await fetchWeather({ fetch, lat: LOCATION.lat, lon: LOCATION.lon });
      if (stopped) return;
      const prev = last;
      let ok = false;
      if (data) {
        last = data;
        try {
          render(data.stale === true);
          ok = true;
        } catch {
          last = prev; // unusable payload: keep what we had
        }
      }
      if (ok && data.stale !== true) {
        failures = 0;
        delay = REFRESH_MS;
      } else if (ok) {
        // The kiosk could only give its cache (network or clock not ready yet): ask again soon.
        failures += 1;
        delay = Math.min(RETRY_FIRST_MS * 2 ** (failures - 1), RETRY_MAX_MS);
      } else {
        failures += 1;
        delay = Math.min(RETRY_FIRST_MS * 2 ** (failures - 1), RETRY_MAX_MS);
        render(true);
      }
    } catch (e) {
      console.warn('weather update failed', e); // the next attempt is still scheduled below
    } finally {
      if (!stopped) timer = setTimeout(tick, delay);
    }
  }

  // Tapping the weather opens the next days (a sideways scroll of the magnets is not a tap).
  if (overlayEl) {
    el.addEventListener('click', () => {
      const t = now();
      if (!last || !overlayEl.hidden || !isClockValid(t)) return;
      const days = daysFrom(last.forecast, t);
      if (days.length) openDays(overlayEl, days);
    });
  }

  render(false);
  tick();
  // Redraw from the last data every minute so the "now" magnet and the rain note follow the clock
  // (also after the clock jumps from 1970 to the real time at boot).
  const minute = setInterval(() => { try { render(lastStale); } catch (e) { console.warn('weather redraw', e); } }, 60 * 1000);
  return {
    stop() { stopped = true; clearTimeout(timer); clearInterval(minute); },
    // One line for the morning greeting: today's range, rain or the best time out, and the hint.
    summary() {
      const t = now();
      if (!last || !isClockValid(t)) return '';
      const rain = rainAlert(last.forecast, t);
      const extra = rain ? `גשם מ־${pad2(rain.getHours())}:00` : bestText(last.forecast, t);
      return [summaryText, extra, dayHint(last.forecast, t) || ''].filter(Boolean).join('. ');
    },
  };
}
