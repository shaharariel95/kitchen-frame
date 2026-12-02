import { fetchWeather, hoursFrom, rainAlert, daysFrom, dayHint, sunEvents, bestTimeOut, stormAlert, rangeLabel } from '../weather.js';
import { iconFor, UMBRELLA_SVG, SUN_SMALL_SVG } from '../icons.js';
import { LOCATION, BIRTHDAY } from '../config.js';
import { isClockValid, formatHebrewCalendar, birthdayToday } from '../time.js';
import { holidayNote } from '../holidays.js';

const REFRESH_MS = 10 * 60 * 1000;
const RETRY_FIRST_MS = 15 * 1000;
const RETRY_MAX_MS = 10 * 60 * 1000;
const MAGNETS = 5; // the next hours: exactly five whole magnets in the row ("now" has its own)
const BIRTH = new Date(BIRTHDAY[0], BIRTHDAY[1] - 1, BIRTHDAY[2]);
const HOURS = 25; // now + the row, which scrolls sideways through the next 24 hours

const pad2 = (n) => String(n).padStart(2, '0');

function placeholders() {
  return Array.from({ length: MAGNETS }, () => '<div class="magnet"><span>—</span><b>—</b></div>').join('');
}

// The big "now" magnet beside the clock: no water level (blue on yellow turns khaki), the rain
// chance written out from 30%, and the storm ring.
function nowHtml(h) {
  if (!h) return '<span>עכשיו</span><b>—</b>';
  return `<span>עכשיו</span>${iconFor(h.code, h.isDay)}<b>${h.temp}°</b>${h.pop >= 30 ? `<i class="pop">גשם ${h.pop}%</i>` : ''}`;
}

// Tomorrow as a big magnet (also in the evening).
const SHORT_DAY = (label) => label.replace(/^יום /, '');
function dayMagnetsHtml(days) {
  return days.slice(1, 2).map((d, k) => {
    const level = d.pop !== null && d.pop >= 10 ? `<i class="level" style="height:${Math.min(100, d.pop)}%"></i>` : '';
    const name = k === 0 ? 'מחר' : SHORT_DAY(d.label);
    const date = k === 0 ? `${SHORT_DAY(d.weekday)}, ${d.date}` : d.date;
    return `<div class="day-magnet d${k + 1}">${level}<span class="dm-name">${name}</span><span class="dm-date">${date}</span>` +
      `${d.code === null ? '' : iconFor(d.code, true)}` +
      `<span class="dm-temp">${deg(d.max)}<small>${deg(d.min)}</small></span>` +
      `<span class="dm-rain">${d.pop === null ? '' : d.pop >= 10 ? `גשם ${d.pop}%` : 'יבש'}</span></div>`;
  }).join('');
}

// Each magnet fills from the bottom up to its rain chance (from 10%); the number shows from 30%.
// Sunrise/sunset markers sit between the hours they fall in and don't count as magnets.
function magnetsHtml(hours, events = []) {
  const items = [];
  // An event in the current hour sits at the start of the row (the "now" magnet is elsewhere).
  for (const e of events) if (e.after === -1) items.push(sunMark(e));
  hours.forEach((h, i) => {
    const level = h.pop >= 10 ? `<i class="level" style="height:${Math.min(100, h.pop)}%"></i>` : '';
    items.push(`<div class="magnet${h.storm ? ' storm' : ''}">${level}<span>${h.label}</span>${iconFor(h.code, h.isDay)}<b>${h.temp}\u00b0</b><i class="pop">${h.pop >= 30 ? `${h.pop}%` : '\u00a0'}</i></div>`);
    for (const e of events) {
      if (e.after === i) items.push(sunMark(e));
    }
  });
  for (let n = hours.length; n < MAGNETS; n++) items.push('<div class="magnet"><span>\u2014</span><b>\u2014</b></div>');
  return items.join('');
}

const sunMark = (e) => `<div class="sun-mark ${e.type}">${SUN_SMALL_SVG}<span>${e.type === 'sunset' ? 'שקיעה' : 'זריחה'}</span><b>${e.label}</b></div>`;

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

// Renders the hourly magnets into `el`, the storm/rain note into `stickyEl`, the next two days into
// `daysEl` and everything else (holiday, best time out, hint, birthday) into `dayEl`; refreshes every 10 min.
export function startWeather(el, stickyEl, {
  fetch = window.fetch.bind(window), now = () => new Date(), overlayEl = null, daysEl = null, dayEl = null, nowEl = null, birth = BIRTH,
} = {}) {
  let timer = null;
  let stopped = false;
  let failures = 0;
  let last = null; // last good payload
  let lastStale = false;
  let scrolledAt = 0;
  let summaryText = '';

  // The day note: holiday or Hanukkah candle, then the best time out, then the hint, then the birthday.
  function dayNote(t, forecast, sunset) {
    if (!dayEl) return;
    const hol = holidayNote(t, sunset);
    const best = forecast ? bestText(forecast, t) : '';
    const hint = forecast ? dayHint(forecast, t) : '';
    const turns = birthdayToday(birth, t);
    const bday = turns ? `יום הולדת שמח! היום בת ${turns === 1 ? 'שנה' : turns === 2 ? 'שנתיים' : turns}` : '';
    if (hol) dayEl.innerHTML = `<span>${hol}</span>`;
    else if (best) { const [label, range] = best.split(': '); dayEl.innerHTML = `<span>${label}<br><b dir="ltr">${range}</b></span>`; }
    else if (hint || bday) dayEl.innerHTML = `<span>${hint || bday}</span>`;
    dayEl.hidden = !(hol || best || hint || bday);
  }

  function hideAll() {
    stickyEl.hidden = true;
    stickyEl.classList.remove('storm');
    if (daysEl) { daysEl.hidden = true; daysEl.innerHTML = ''; }
  }

  function render(stale) {
    const t = now();
    lastStale = stale;
    if (!last || !isClockValid(t)) { // nothing yet, or the 1970 clock before network time
      el.innerHTML = `<div class="magnets">${placeholders()}</div>`;
      if (nowEl) { nowEl.innerHTML = nowHtml(null); nowEl.classList.remove('storm'); }
      hideAll();
      if (isClockValid(t)) dayNote(t, null, null); // the holiday and the birthday need no weather
      else if (dayEl) dayEl.hidden = true;
      return;
    }
    const hours = hoursFrom(last.forecast, t, HOURS);
    const days = daysFrom(last.forecast, t);
    // By day today's range; in the evening tonight's low (tomorrow has its own magnet).
    const rangeText = rangeLabel(last.forecast, t);
    const range = `<span class="range">${rangeText}</span>`;
    summaryText = rangeText;
    // The screensaver clock shows the current temperature next to it.
    const clockEl = document.getElementById('clock');
    if (clockEl && hours[0]) clockEl.dataset.temp = `${hours[0].temp}°`;
    const ago = stale ? `<span class="updated">${agoText(t.getTime() - last.fetchedAt)}</span>` : '';
    // Keep the user's sideways scroll while they are using it; drift back to "now" after 30 s.
    const prev = el.querySelector('.magnets');
    const keep = prev && Date.now() - scrolledAt < 30000 ? prev.scrollLeft : 0;
    if (nowEl) {
      nowEl.innerHTML = nowHtml(hours[0]);
      nowEl.classList.toggle('storm', !!(hours[0] && hours[0].storm));
    }
    const events = sunEvents(last.forecast, t, hours).map((e) => ({ ...e, after: e.after - 1 }));
    el.innerHTML = `<div class="magnets">${hours.length > 1 ? magnetsHtml(hours.slice(1), events) : placeholders()}</div><div class="meta">${range}<span class="hdate">${formatHebrewCalendar(t)}</span>${ago}</div>`;
    const row = el.querySelector('.magnets');
    row.scrollLeft = keep;
    row.addEventListener('scroll', () => { scrolledAt = Date.now(); }, { passive: true });
    if (daysEl) {
      daysEl.innerHTML = dayMagnetsHtml(days);
      daysEl.hidden = days.length < 2;
    }
    const sun = days[0] && days[0].sunset ? days[0].sunset.split(':') : null;
    dayNote(t, last.forecast, sun ? new Date(t.getFullYear(), t.getMonth(), t.getDate(), +sun[0], +sun[1]) : null);
    // The weather note: a storm first, else rain; hidden otherwise.
    const storm = stormAlert(last.forecast, t);
    const rain = rainAlert(last.forecast, t);
    stickyEl.classList.toggle('storm', !!storm);
    if (storm) {
      const when = storm.start.getHours() === t.getHours() ? 'עכשיו' : `מ־${pad2(storm.start.getHours())}:00`;
      stickyEl.innerHTML = `${iconFor(95, true)}<span>${storm.thunder ? 'סופת ברקים' : 'רוח חזקה'} ${when}</span>` +
        (storm.gust ? `<small>משבים עד ${storm.gust} קמ״ש</small>` : '');
      stickyEl.hidden = false;
    } else if (rain) {
      const text = rain.getHours() === t.getHours() ? 'יורד גשם עכשיו' : `גשם מ־${pad2(rain.getHours())}:00`;
      stickyEl.innerHTML = `${UMBRELLA_SVG}<span>${text}</span>`;
      stickyEl.hidden = false;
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
    const open = () => {
      const t = now();
      if (!last || !overlayEl.hidden || !isClockValid(t)) return;
      const days = daysFrom(last.forecast, t);
      if (days.length) openDays(overlayEl, days);
    };
    el.addEventListener('click', open);
    if (daysEl) daysEl.addEventListener('click', open);
    if (nowEl) nowEl.addEventListener('click', open);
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
      const storm = stormAlert(last.forecast, t);
      const rain = rainAlert(last.forecast, t);
      const extra = storm ? `${storm.thunder ? 'סופת ברקים' : 'רוח חזקה'} מ־${pad2(storm.start.getHours())}:00`
        : rain ? `גשם מ־${pad2(rain.getHours())}:00` : bestText(last.forecast, t);
      return [summaryText, extra, dayHint(last.forecast, t) || ''].filter(Boolean).join('. ');
    },
  };
}
