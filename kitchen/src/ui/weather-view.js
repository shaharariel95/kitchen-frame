import { fetchWeather, hoursFrom, rainAlert } from '../weather.js';
import { iconFor, UMBRELLA_SVG } from '../icons.js';
import { LOCATION } from '../config.js';

const REFRESH_MS = 10 * 60 * 1000;
const RETRY_FIRST_MS = 15 * 1000;
const RETRY_MAX_MS = 10 * 60 * 1000;
const MAGNETS = 8;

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
export function startWeather(el, stickyEl, { fetch = window.fetch.bind(window), now = () => new Date() } = {}) {
  let timer = null;
  let stopped = false;
  let failures = 0;
  let last = null; // last good payload

  function render(stale) {
    const t = now();
    if (!last) {
      el.innerHTML = `<div class="magnets">${placeholders()}</div>`;
      stickyEl.hidden = true;
      return;
    }
    const hours = hoursFrom(last.forecast, t, MAGNETS);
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
      if (ok) {
        failures = 0;
        delay = REFRESH_MS;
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

  render(false);
  tick();
  return { stop() { stopped = true; clearTimeout(timer); } };
}
