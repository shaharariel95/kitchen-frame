import { fetchWeather, hoursFrom, rainAlert, daysFrom } from '../weather.js';
import { iconFor, UMBRELLA_SVG } from '../icons.js';
import { LOCATION } from '../config.js';
import { isClockValid } from '../time.js';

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

function magnetsHtml(hours) {
  const items = hours.map((h, i) =>
    `<div class="magnet${i === 0 ? ' now' : ''}"><span>${h.label}</span>${iconFor(h.code, h.isDay)}<b>${h.temp}\u00b0</b></div>`);
  while (items.length < MAGNETS) items.push('<div class="magnet"><span>\u2014</span><b>\u2014</b></div>');
  return items.join('');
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
    '<p class="steps-title">התחזית לימים הקרובים</p><div class="days">' +
    days.map((d) =>
      `<div class="day"><span class="day-name">${d.label}<small>${d.date}</small></span>` +
      `${d.code === null ? '' : iconFor(d.code, true)}` +
      `<span class="day-temp"><b>${deg(d.max)}</b> ${deg(d.min)}</span>` +
      `<span class="day-rain">${d.pop === null ? '' : `גשם ${d.pop}%`}</span></div>`).join('') +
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

  function render(stale) {
    const t = now();
    lastStale = stale;
    if (!last || !isClockValid(t)) { // nothing yet, or the 1970 clock before network time
      el.innerHTML = `<div class="magnets">${placeholders()}</div>`;
      stickyEl.hidden = true;
      return;
    }
    const hours = hoursFrom(last.forecast, t, HOURS);
    const ago = stale ? `<div class="updated">${agoText(t.getTime() - last.fetchedAt)}</div>` : '';
    el.innerHTML = `<div class="magnets">${hours.length ? magnetsHtml(hours) : placeholders()}</div>${ago}`;
    const rain = rainAlert(last.forecast, t);
    if (rain) {
      stickyEl.innerHTML = `${UMBRELLA_SVG}<span>גשם מ־${pad2(rain.getHours())}:00</span>`;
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
    } catch {
      // fall through: the next attempt must still be scheduled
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
  return { stop() { stopped = true; clearTimeout(timer); clearInterval(minute); } };
}
