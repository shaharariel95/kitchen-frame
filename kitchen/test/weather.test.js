// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import { fetchWeather, hoursFrom, rainAlert } from '../src/weather.js';
import { iconFor } from '../src/icons.js';
import { startWeather } from '../src/ui/weather-view.js';

const fixture = JSON.parse(fs.readFileSync('dev/fixtures/weather.json', 'utf8'));
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);

// Fixture copy where every hour is dry and has pop 0, so tests set only what they need.
function dryForecast() {
  const f = JSON.parse(JSON.stringify(fixture.forecast));
  f.hourly.precipitation_probability = f.hourly.precipitation_probability.map(() => 0);
  f.hourly.weather_code = f.hourly.weather_code.map(() => 1);
  return f;
}
const idx = (f, s) => f.hourly.time.indexOf(s);

afterEach(() => { vi.useRealTimers(); });

describe('hoursFrom', () => {
  it('8 hours starting at now', () => {
    const hours = hoursFrom(fixture.forecast, at(2, 14, 10));
    expect(hours).toHaveLength(8);
    expect(hours.map((h) => h.label)).toEqual(['עכשיו', '15', '16', '17', '18', '19', '20', '21']);
    expect(hours[0].time).toEqual(at(2, 14));
    expect(hours[0].temp).toBe(Math.round(fixture.forecast.hourly.temperature_2m[14]));
    expect(hours[0]).toHaveProperty('code');
    expect(typeof hours[0].isDay).toBe('boolean');
    expect(typeof hours[0].pop).toBe('number');
  });

  it('crosses midnight', () => {
    const hours = hoursFrom(fixture.forecast, at(2, 22, 10));
    expect(hours.map((h) => h.label)).toEqual(['עכשיו', '23', '00', '01', '02', '03', '04', '05']);
    expect(hours[2].time).toEqual(at(3, 0));
  });

  it('returns fewer hours when data runs out, and [] when now is outside the data', () => {
    expect(hoursFrom(fixture.forecast, at(8, 22, 0))).toHaveLength(2);
    expect(hoursFrom(fixture.forecast, at(12, 12, 0))).toEqual([]);
  });
});

describe('rainAlert', () => {
  it('none when all pop < 50 and no rain codes', () => {
    const f = dryForecast();
    f.hourly.precipitation_probability[idx(f, '2026-12-02T18:00')] = 49;
    f.hourly.weather_code[idx(f, '2026-12-02T19:00')] = 3;
    expect(rainAlert(f, at(2, 14, 10))).toBeNull();
  });

  it('first rainy hour today (by pop, and by code)', () => {
    const f = dryForecast();
    f.hourly.precipitation_probability[idx(f, '2026-12-02T18:00')] = 50;
    f.hourly.weather_code[idx(f, '2026-12-02T20:00')] = 61;
    expect(rainAlert(f, at(2, 14, 10))).toEqual(at(2, 18));
    f.hourly.precipitation_probability[idx(f, '2026-12-02T18:00')] = 10;
    expect(rainAlert(f, at(2, 14, 10))).toEqual(at(2, 20));
  });

  it('counts the current hour but not earlier hours', () => {
    const f = dryForecast();
    f.hourly.precipitation_probability[idx(f, '2026-12-02T13:00')] = 90;
    expect(rainAlert(f, at(2, 14, 10))).toBeNull();
    f.hourly.precipitation_probability[idx(f, '2026-12-02T14:00')] = 90;
    expect(rainAlert(f, at(2, 14, 10))).toEqual(at(2, 14));
  });

  it('ignores rain after 23:00 but includes 23:00', () => {
    const f = dryForecast();
    f.hourly.weather_code[idx(f, '2026-12-03T00:00')] = 65;
    f.hourly.precipitation_probability[idx(f, '2026-12-03T05:00')] = 100;
    expect(rainAlert(f, at(2, 14, 10))).toBeNull();
    f.hourly.weather_code[idx(f, '2026-12-02T23:00')] = 95;
    expect(rainAlert(f, at(2, 14, 10))).toEqual(at(2, 23));
  });
});

describe('iconFor', () => {
  const codes = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];
  it('every code 0-99 used by WMO returns an svg', () => {
    for (const code of codes) {
      for (const isDay of [true, false]) {
        const svg = iconFor(code, isDay);
        expect(svg.startsWith('<svg'), `code ${code}`).toBe(true);
        expect(svg.endsWith('</svg>')).toBe(true);
      }
    }
    expect(iconFor(42, true).startsWith('<svg')).toBe(true); // unknown code falls back
  });
  it('night variants differ for clear and partly cloudy only', () => {
    expect(iconFor(0, false)).not.toBe(iconFor(0, true));
    expect(iconFor(2, false)).not.toBe(iconFor(2, true));
    expect(iconFor(63, false)).toBe(iconFor(63, true));
  });
});

describe('fetchWeather', () => {
  it('returns the payload on 200 and null on non-200 or network error', async () => {
    const ok = vi.fn(async () => ({ ok: true, status: 200, json: async () => fixture }));
    expect(await fetchWeather({ fetch: ok, lat: 31.778, lon: 35.234 })).toEqual(fixture);
    expect(ok.mock.calls[0][0]).toBe('/api/weather?lat=31.778&lon=35.234');
    const bad = async () => ({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) });
    expect(await fetchWeather({ fetch: bad, lat: 1, lon: 2 })).toBeNull();
    const boom = async () => { throw new Error('net'); };
    expect(await fetchWeather({ fetch: boom, lat: 1, lon: 2 })).toBeNull();
  });
});

describe('weather view', () => {
  const setup = () => {
    document.body.innerHTML = '<div id="weather"></div><div id="sticky" hidden></div><div id="days" hidden></div><div id="daynote" hidden></div><div id="now"></div>';
    return [document.getElementById('weather'), document.getElementById('sticky'), document.getElementById('days'), document.getElementById('daynote')];
  };
  const resp = (status, body) => ({ ok: status === 200, status, json: async () => body });
  // `fetch` answers the main forecast; /api/rain goes to `rainFetch`, which fails unless a test gives
  // one, and /api/status to `statusFetch` (404 unless given, like a kiosk without it).
  const opts = (o) => {
    const rain = o.rainFetch || (async () => resp(503, {}));
    const status = o.statusFetch || (async () => resp(404, { error: 'not-found' }));
    const route = (url) => {
      if (String(url).startsWith('/api/rain')) {
        return rain(url);
      }
      return String(url).startsWith('/api/status') ? status(url) : o.fetch(url);
    };
    return {
      ...o,
      fetch: route,
      daysEl: document.getElementById('days'), dayEl: document.getElementById('daynote'), nowEl: document.getElementById('now'),
    };
  };

  it('503 shows placeholders and schedules a retry', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const fetch = vi.fn(async () => resp(503, { error: 'unavailable' }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    const magnets = el.querySelectorAll('.magnet');
    expect(magnets).toHaveLength(5);
    expect([...magnets].every((m) => m.textContent.includes('—'))).toBe(true);
    expect(sticky.hidden).toBe(true);
    expect(document.getElementById('days').hidden).toBe(true);
    expect(document.getElementById('daynote').textContent).toBe('עוד 3 ימים לחנוכה'); // the holiday needs no weather
    await vi.advanceTimersByTimeAsync(14999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30000); // second retry after 30 s
    expect(fetch).toHaveBeenCalledTimes(3);
    w.stop();
  });

  it('retry backoff doubles and caps at 10 minutes', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const fetch = vi.fn(async () => resp(503, {}));
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    for (const ms of [15000, 30000, 60000, 120000, 240000, 480000, 600000, 600000]) {
      const before = fetch.mock.calls.length;
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(fetch.mock.calls.length).toBe(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetch.mock.calls.length).toBe(before + 1);
    }
    w.stop();
  });

  it('good data renders 24 magnets, a yellow current one, and refreshes every 10 min', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const fetch = vi.fn(async () => resp(200, { ...fixture, stale: false }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    const magnets = el.querySelectorAll('.magnet');
    expect(magnets).toHaveLength(24);
    const nowEl = document.getElementById('now');
    expect(nowEl.textContent).toContain('עכשיו');
    expect(nowEl.querySelector('svg')).not.toBeNull();
    expect(nowEl.querySelector('.level')).toBeNull(); // no water level on yellow
    expect(magnets[0].querySelector('span').textContent).toBe('15'); // the row starts at the next hour
    expect(el.textContent).not.toContain('עודכן');
    await vi.advanceTimersByTimeAsync(600000);
    expect(fetch).toHaveBeenCalledTimes(2);
    w.stop();
  });

  it('shows the rain sticky note only when rain is coming', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const f = dryForecast();
    f.hourly.weather_code[idx(f, '2026-12-02T18:00')] = 63;
    const fetch = vi.fn(async () => resp(200, { fetchedAt: 1, stale: false, forecast: f }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(sticky.hidden).toBe(false);
    expect(sticky.textContent).toContain('גשם מ־18:00');
    expect(sticky.querySelector('svg')).not.toBeNull();
    w.stop();
    expect(document.getElementById('daynote').textContent).toBe('עוד 3 ימים לחנוכה'); // no longer competes with rain
    const [el2, sticky2] = setup();
    const cold = dryForecast(); // dry but too cold to go out
    cold.hourly.temperature_2m = cold.hourly.temperature_2m.map(() => 13);
    const dry = vi.fn(async () => resp(200, { fetchedAt: 1, stale: false, forecast: cold }));
    const w2 = startWeather(el2, sticky2, opts({ fetch: dry, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(sticky2.hidden).toBe(true); // no rain: the weather note is hidden
    w2.stop();
  });

  it('the day note: holiday first, then the best time out, then the hint; storm and rain stay on the top note', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const note = document.getElementById('daynote');
    const f = dryForecast();
    f.hourly.temperature_2m = f.hourly.temperature_2m.map(() => 20);
    f.hourly.precipitation_probability[idx(f, '2026-12-02T13:00')] = 40;
    f.daily.temperature_2m_min[0] = 5; // would give the "cold" hint
    const fetch = vi.fn(async () => resp(200, { fetchedAt: 1, stale: false, forecast: f }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 9, 30) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(sticky.hidden).toBe(true);
    expect(note.textContent).toBe('עוד 3 ימים לחנוכה');
    expect(w.summary()).toContain('הכי טוב לצאת: 14:00–20:00. קר היום');
    w.stop();

    // The same weather a month later, with no holiday within a week: the best time out.
    const [el2, sticky2] = setup();
    const g = JSON.parse(JSON.stringify(f));
    g.hourly.time = g.hourly.time.map((x) => x.replace('2026-12-', '2027-01-'));
    g.daily.time = g.daily.time.map((x) => x.replace('2026-12-', '2027-01-'));
    const fetch2 = vi.fn(async () => resp(200, { fetchedAt: 1, stale: false, forecast: g }));
    const w2 = startWeather(el2, sticky2, opts({ fetch: fetch2, now: () => new Date(2027, 0, 2, 9, 30) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(document.getElementById('daynote').textContent).toBe('הכי טוב לצאת14:00–20:00');
    w2.stop();
  });

  it('a storm takes the weather note, orange, with the gusts and rings on its hours; one day magnet', async () => {
    vi.useFakeTimers();
    const [el, sticky, days] = setup();
    const f = dryForecast();
    f.hourly.wind_gusts_10m = f.hourly.time.map(() => 20);
    f.hourly.weather_code[idx(f, '2026-12-02T16:00')] = 63; // rain before the storm: the storm still wins
    f.hourly.weather_code[idx(f, '2026-12-02T17:00')] = 95;
    f.hourly.wind_gusts_10m[idx(f, '2026-12-02T18:00')] = 65;
    f.daily.precipitation_probability_max[1] = 60;
    f.daily.precipitation_probability_max[2] = 5;
    const fetch = vi.fn(async () => resp(200, { fetchedAt: 1, stale: false, forecast: f }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(sticky.classList.contains('storm')).toBe(true);
    expect(sticky.textContent).toBe('סופת ברקים מ־17:00משבים עד 65 קמ״ש');
    expect([...el.querySelectorAll('.magnet.storm')].map((m) => m.querySelector('span').textContent)).toEqual(['17', '18']);
    const dm = days.querySelectorAll('.day-magnet');
    expect(days.hidden).toBe(false);
    expect(dm).toHaveLength(1);
    expect(dm[0].querySelector('.dm-name').textContent).toBe('מחר');
    expect(dm[0].querySelector('.dm-date').textContent).toBe('חמישי, 3 בדצמבר');
    expect(dm[0].querySelector('.dm-rain').textContent).toBe('גשם 60%');
    expect(document.getElementById('now').classList.contains('storm')).toBe(false);
    w.stop();
  });

  it('the label under the hours: the low tonight in the evening, kept on a failure, absent on the 1970 clock', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    let nowMs = at(2, 20, 10).getTime();
    const fetch = sequence(() => resp(200, { ...fixture, stale: false, fetchedAt: nowMs }), () => resp(503, {}));
    const w = startWeather(el, sticky, opts({ fetch, now: () => new Date(nowMs) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(el.querySelector('.range').textContent).toMatch(/^הלילה עד \d+°$/);
    expect(el.textContent).not.toContain('מחר');
    const label = el.querySelector('.range').textContent;
    nowMs += 600000;
    await vi.advanceTimersByTimeAsync(600000); // ?fake=down after a good fetch: the last good data stays
    expect(el.querySelector('.range').textContent).toBe(label);
    w.stop();

    const [el2, sticky2] = setup();
    const w2 = startWeather(el2, sticky2, opts({ fetch: vi.fn(async () => good()), now: () => new Date(0) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(el2.querySelector('.range')).toBeNull();
    expect(document.getElementById('days').hidden).toBe(true);
    expect(document.getElementById('daynote').hidden).toBe(true);
    expect(document.getElementById('now').textContent).toBe('עכשיו—');
    w2.stop();
  });

  it('stale data shows updated-ago', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const now = at(2, 14, 10);
    const fetch = vi.fn(async () => resp(200, { forecast: fixture.forecast, stale: true, fetchedAt: now.getTime() - 40 * 60000 }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => now }));
    await vi.advanceTimersByTimeAsync(0);
    expect(el.textContent).toContain('עודכן לפני 40 דק׳');
    w.stop();
  });

  it('stale data older than an hour uses hours', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const now = at(2, 14, 10);
    const fetch = vi.fn(async () => resp(200, { forecast: fixture.forecast, stale: true, fetchedAt: now.getTime() - 130 * 60000 }));
    const w = startWeather(el, sticky, opts({ fetch, now: () => now }));
    await vi.advanceTimersByTimeAsync(0);
    expect(el.textContent).toContain('עודכן לפני 2 שע׳');
    w.stop();
  });

  const good = () => resp(200, { ...fixture, stale: false });
  const sequence = (...responses) => {
    let n = 0;
    return vi.fn(async () => responses[Math.min(n++, responses.length - 1)]());
  };

  it('malformed payload shows placeholders and retries at 15 s', async () => {
    vi.useFakeTimers();
    for (const bad of [
      { fetchedAt: 1, stale: false, forecast: { hourly: {} } },
      { fetchedAt: 1, stale: false, forecast: { hourly: { ...fixture.forecast.hourly, time: ['nonsense'] } } },
      { fetchedAt: 1, stale: false, forecast: { hourly: { ...fixture.forecast.hourly, temperature_2m: [1] } } },
    ]) {
      const [el, sticky] = setup();
      const fetch = vi.fn(async () => resp(200, bad));
      const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
      await vi.advanceTimersByTimeAsync(0);
      expect(el.querySelectorAll('.magnet')).toHaveLength(5);
      expect(el.textContent).toContain('—');
      await vi.advanceTimersByTimeAsync(15000);
      expect(fetch).toHaveBeenCalledTimes(2);
      w.stop();
    }
  });

  it('a render error does not stop the refresh chain', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    let broken = false;
    const fetch = vi.fn(async () => good());
    const now = () => { if (broken) throw new Error('boom'); return at(2, 14, 10); };
    const w = startWeather(el, sticky, opts({ fetch, now })); // initial render ok
    broken = true; // every render during the first fetch throws
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    broken = false;
    await vi.advanceTimersByTimeAsync(15000); // chain survived: retry after 15 s
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.magnet svg')).not.toBeNull();
    w.stop();
  });

  it('failure after a success keeps the last good magnets and shows the age', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const t0 = at(2, 14, 10).getTime();
    let nowMs = t0;
    const fetch = sequence(() => resp(200, { ...fixture, stale: false, fetchedAt: t0 }), () => resp(503, {}));
    const w = startWeather(el, sticky, opts({ fetch, now: () => new Date(nowMs) }));
    await vi.advanceTimersByTimeAsync(0);
    nowMs = t0 + 600000;
    await vi.advanceTimersByTimeAsync(600000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.magnet svg')).not.toBeNull();
    expect(el.textContent).toContain('עודכן לפני 10 דק׳');
    w.stop();
  });

  it('success after failures resets to the 10-minute cadence', async () => {
    vi.useFakeTimers();
    const [el, sticky] = setup();
    const fetch = sequence(() => resp(503, {}), () => resp(503, {}), good);
    const w = startWeather(el, sticky, opts({ fetch, now: () => at(2, 14, 10) }));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(15000);
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(599999);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(4);
    w.stop();
  });
});

describe('one day by the hour', () => {
  const resp = (body) => ({ ok: true, status: 200, json: async () => body });
  async function open(now = at(2, 10, 20)) {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="weather"></div><div id="sticky" hidden></div><div id="now"></div><div id="overlay" hidden></div>';
    const overlay = document.getElementById('overlay');
    const fetch = vi.fn(async () => resp({ ...fixture, fetchedAt: now.getTime() }));
    const w = startWeather(document.getElementById('weather'), document.getElementById('sticky'),
      { fetch, now: () => now, overlayEl: overlay, nowEl: document.getElementById('now') });
    await vi.advanceTimersByTimeAsync(0);
    document.getElementById('now').click();
    return { overlay, w };
  }

  it('"now" shows no rain line', async () => {
    const { w } = await open(at(2, 12, 5)); // pop 90 this hour
    expect(document.getElementById('now').textContent).not.toContain('%');
    w.stop();
  });

  it('a day row opens that day; tabs switch in place; כל השבוע goes back', async () => {
    const { overlay, w } = await open();
    const rows = overlay.querySelectorAll('.days-card .day');
    expect(rows).toHaveLength(7);
    rows[2].click(); // Dec 4
    expect(overlay.querySelector('.dh-title').textContent).toBe('שישי, 4 בדצמבר');
    expect(overlay.querySelector('.dh-sum').textContent).toBe('15° / 11°, גשם 100%');
    expect(overlay.querySelectorAll('.hc')).toHaveLength(24);
    expect(overlay.querySelector('.dh-tab.on').textContent).toBe('שישי');
    overlay.querySelectorAll('.dh-tab')[0].click(); // today, from 10:00
    expect(overlay.querySelectorAll('.hc.past')).toHaveLength(10);
    expect(overlay.querySelectorAll('.hc.now')).toHaveLength(1);
    expect(overlay.querySelector('.hc.now span').textContent).toBe('10');
    expect(overlay.querySelector('.dh-tab.on').textContent).toBe('היום');
    overlay.querySelector('.week').click();
    expect(overlay.querySelector('.days-card')).not.toBeNull();
    overlay.querySelector('.days-card .close').click();
    expect(overlay.hidden).toBe(true);
    w.stop();
  });

  it('the storm hours get the ring; the last day shows what the data has', async () => {
    const { overlay, w } = await open();
    overlay.querySelectorAll('.days-card .day')[1].click(); // Dec 3: thunder at 13–14
    expect([...overlay.querySelectorAll('.hc.storm')].map((c) => c.querySelector('span').textContent)).toEqual(['13', '14']);
    overlay.querySelectorAll('.dh-tab')[6].click();
    expect(overlay.querySelectorAll('.hc')).toHaveLength(24);
    w.stop();
  });

  it('today\'s storm hours that are already past lose the ring', async () => {
    const { overlay, w } = await open(at(3, 16, 0)); // Dec 3 at 16:00, after the thunder at 13–14
    overlay.querySelectorAll('.days-card .day')[0].click();
    const cell = (h) => [...overlay.querySelectorAll('.hc')].find((c) => c.querySelector('span').textContent === h);
    expect(cell('13').classList.contains('past')).toBe(true);
    expect(cell('14').classList.contains('past')).toBe(true);
    expect(overlay.querySelectorAll('.hc.storm')).toHaveLength(0);
    w.stop();
  });
});

describe('rain amounts from five forecasts', () => {
  const rainFixture = JSON.parse(fs.readFileSync('dev/fixtures/rain.json', 'utf8'));
  const resp = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const S = ' ';
  // A rain payload with five forecasts for the given hours and days.
  const rainPayload = (hours, days) => {
    const hourly = { time: Object.keys(hours) };
    const daily = { time: Object.keys(days) };
    ['a', 'b', 'c', 'd', 'e'].forEach((m, k) => {
      hourly[`precipitation_${m}`] = Object.values(hours).map((v) => v[k]);
      daily[`precipitation_sum_${m}`] = Object.values(days).map((v) => v[k]);
    });
    return { hourly, daily };
  };

  async function start({ now, forecast = fixture.forecast, rain = rainFixture, rainStatus = 200 }) {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="weather"></div><div id="sticky" hidden></div><div id="days" hidden></div><div id="daynote" hidden></div><div id="now"></div><div id="overlay" hidden></div><div id="saverwx"></div>';
    const fetch = vi.fn(async (url) => (String(url).startsWith('/api/rain')
      ? resp(rainStatus, { fetchedAt: now.getTime(), stale: false, forecast: rain })
      : resp(200, { fetchedAt: now.getTime(), stale: false, forecast })));
    const w = startWeather(document.getElementById('weather'), document.getElementById('sticky'), {
      fetch, now: () => now, overlayEl: document.getElementById('overlay'), daysEl: document.getElementById('days'),
      dayEl: document.getElementById('daynote'), nowEl: document.getElementById('now'), saverEl: document.getElementById('saverwx'),
    });
    await vi.advanceTimersByTimeAsync(0);
    return { w, fetch, sticky: document.getElementById('sticky'), overlay: document.getElementById('overlay') };
  }
  const magnet = (h) => [...document.querySelectorAll('#weather .magnet')].find((m) => m.querySelector('span').textContent === h);
  const dropsOf = (el) => { const d = el.querySelector('.drops'); return { n: d.querySelectorAll('svg').length, maybe: d.classList.contains('maybe') }; };

  it('without the rain request the screen looks as before: no drops, no mm, no gauge', async () => {
    const { w, overlay } = await start({ now: at(4, 10, 12), rainStatus: 503 });
    expect(document.querySelector('.drops')).toBeNull();
    expect(document.querySelector('.magnets.rain, .day-magnet.rain')).toBeNull();
    expect(document.querySelector('.dm-mm')).toBeNull();
    expect(document.body.textContent).not.toContain('מ״מ');
    document.getElementById('now').click();
    expect(overlay.querySelector('.gauge, .day-amt')).toBeNull();
    overlay.querySelectorAll('.days-card .day')[0].click();
    expect(overlay.querySelector('.drops, .ln')).toBeNull();
    expect(overlay.querySelector('.dh-card.rain')).toBeNull();
    w.stop();
  });

  it('hour magnets get drops (hour 21: two solid), every magnet keeps a drops row, and tomorrow its total', async () => {
    const { w } = await start({ now: at(4, 10, 12) });
    expect(document.querySelector('.magnets.rain')).not.toBeNull();
    expect(dropsOf(magnet('21'))).toEqual({ n: 2, maybe: false });
    expect([...document.querySelectorAll('#weather .magnet')].every((m) => m.querySelector('.drops'))).toBe(true);
    expect(document.querySelector('.dm-mm').textContent).toBe(`כ־5${S}מ״מ`);
    w.stop();
  });

  it('the rain request failing later keeps the last good amounts', async () => {
    const { w, fetch } = await start({ now: at(4, 10, 12) });
    fetch.mockImplementation(async (url) => (String(url).startsWith('/api/rain')
      ? resp(503, {}) : resp(200, { fetchedAt: at(4, 10, 12).getTime(), stale: false, forecast: fixture.forecast })));
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(dropsOf(magnet('21'))).toEqual({ n: 2, maybe: false });
    w.stop();
  });

  it('the day card adds the total to the summary and drops to each hour', async () => {
    const { w, overlay } = await start({ now: at(4, 10, 12) });
    document.getElementById('now').click();
    overlay.querySelectorAll('.days-card .day')[0].click();
    expect(overlay.querySelector('.dh-sum em').textContent).toMatch(new RegExp(`^גשם \\d+%, כ־21${S}מ״מ$`));
    expect(overlay.querySelectorAll('.hc .ln')).toHaveLength(24);
    const cell = (h) => [...overlay.querySelectorAll('.hc')].find((c) => c.querySelector('span').textContent === h);
    expect(dropsOf(cell('08'))).toEqual({ n: 1, maybe: false }); // 4 of 5 wet
    expect(dropsOf(cell('07'))).toEqual({ n: 1, maybe: true }); // 3 of 5 wet
    expect(cell('07').classList.contains('past')).toBe(true); // past hours keep their drops, faded
    w.stop();
  });

  it('the 7-day card: a gauge and two lines per wet day', async () => {
    const { w, overlay } = await start({ now: at(4, 10, 12) });
    document.getElementById('now').click();
    const rows = overlay.querySelectorAll('.days-card.rain .day');
    expect(rows[0].querySelector('.amt-tx').textContent).toBe(`כ־21${S}מ״מבין 12 ל־33${S}מ״מ`);
    expect(rows[0].querySelector('.water').style.height).toBe('45px'); // 62 × √(20.7 / 40)
    expect(rows[0].querySelector('.band').style.height).toBe('56px'); // 62 × √(32.9 / 40)
    expect(rows[4].querySelector('.amt-tx b').classList.contains('maybe')).toBe(true); // Dec 8: אולי כ־4
    rows[1].click(); // still opens the day
    expect(overlay.querySelector('.dh-title').textContent).toBe('שבת, 5 בדצמבר');
    w.stop();
  });

  describe('notes', () => {
    const f = () => dryForecast();
    const set = (fc, key, code, pop) => { const i = idx(fc, key); fc.hourly.weather_code[i] = code; fc.hourly.precipitation_probability[i] = pop; };
    const sums = { '2026-12-04': [10, 12, 20, 21, 30] };

    it('rain the forecasts agree on: the old text and today\'s total', async () => {
      const fc = f(); set(fc, '2026-12-04T16:00', 61, 80);
      const { w, sticky } = await start({ now: at(4, 10, 12), forecast: fc, rain: rainPayload({ '2026-12-04T16:00': [1, 1.2, 2, 0.5, 3] }, sums) });
      expect(sticky.querySelector('span').textContent).toBe('גשם מ־16:00');
      expect(sticky.querySelector('small').textContent).toBe(`כ־20${S}מ״מ היום`);
      w.stop();
    });

    it('rain only some forecasts expect: "maybe a drizzle", no total', async () => {
      const fc = f(); set(fc, '2026-12-04T16:00', 61, 80);
      const { w, sticky } = await start({ now: at(4, 10, 12), forecast: fc, rain: rainPayload({ '2026-12-04T16:00': [0, 0, 0, 0, 0.5] }, sums) });
      expect(sticky.querySelector('span').textContent).toBe('אולי טפטוף מ־16:00');
      expect(sticky.querySelector('small')).toBeNull();
      w.stop();
    });

    it('a thunder storm by day: today\'s total instead of the gusts', async () => {
      const fc = f(); set(fc, '2026-12-04T16:00', 95, 90);
      const { w, sticky } = await start({ now: at(4, 10, 12), forecast: fc, rain: rainPayload({ '2026-12-04T16:00': [1, 1, 1, 1, 1] }, sums) });
      expect(sticky.querySelector('span').textContent).toBe('סופת ברקים מ־16:00');
      expect(sticky.querySelector('small').textContent).toBe(`כ־20${S}מ״מ היום`);
      w.stop();
    });

    it('a thunder storm in the evening: what is still to come tonight', async () => {
      const fc = f(); set(fc, '2026-12-04T21:00', 95, 90);
      const hours = { '2026-12-04T19:00': [9, 9, 9, 9, 9], '2026-12-04T21:00': [3, 3, 3, 3, 3], '2026-12-05T02:00': [2, 2, 2, 2, 2], '2026-12-05T07:00': [9, 9, 9, 9, 9] };
      const { w, sticky } = await start({ now: at(4, 19, 40), forecast: fc, rain: rainPayload(hours, sums) });
      expect(sticky.querySelector('small').textContent).toBe(`עוד כ־5${S}מ״מ הלילה`);
      w.stop();
    });

    it('rain in the evening: what is still to come tonight instead of the day total', async () => {
      const fc = f(); set(fc, '2026-12-04T21:00', 61, 90);
      const hours = { '2026-12-04T19:00': [9, 9, 9, 9, 9], '2026-12-04T21:00': [3, 3, 3, 3, 3], '2026-12-05T02:00': [2, 2, 2, 2, 2], '2026-12-05T07:00': [9, 9, 9, 9, 9] };
      const { w, sticky } = await start({ now: at(4, 19, 40), forecast: fc, rain: rainPayload(hours, sums) });
      expect(sticky.querySelector('span').textContent).toBe('גשם מ־21:00');
      expect(sticky.querySelector('small').textContent).toBe(`עוד כ־5${S}מ״מ הלילה`);
      w.stop();
    });

    it('a storm of gusts only keeps the gust line', async () => {
      const fc = f(); const i = idx(fc, '2026-12-04T16:00'); fc.hourly.wind_gusts_10m[i] = 62;
      const { w, sticky } = await start({ now: at(4, 10, 12), forecast: fc, rain: rainPayload({ '2026-12-04T16:00': [1, 1, 1, 1, 1] }, sums) });
      expect(sticky.querySelector('small').textContent).toBe('משבים עד 62 קמ״ש');
      w.stop();
    });
  });

  describe('the screensaver weather', () => {
    const sw = () => document.getElementById('saverwx');
    const facts = () => [...sw().querySelectorAll('.fact')].map((e) => e.textContent);
    const next = () => [...sw().querySelectorAll('.sw-next > span')].map((e) => e.textContent);

    it('the sky now, the highest chance, the rain still to come and the next three hours', async () => {
      const { w } = await start({ now: at(4, 10, 12) });
      expect(sw().querySelector('.sw-now svg')).not.toBeNull();
      expect(sw().querySelector('.sw-now b').textContent).toMatch(/^\d+°$/);
      expect(facts()).toHaveLength(2);
      expect(facts()[0]).toMatch(/^\d+%$/);
      expect(facts()[1]).toMatch(new RegExp(`^כ־\\d+${S}מ״מ$`));
      expect(next().map((t) => t.slice(0, 2))).toEqual(['11', '12', '13']);
      w.stop();
    });

    it('without rain data there is no gauge row', async () => {
      const { w } = await start({ now: at(4, 10, 12), rainStatus: 503 });
      expect(facts()).toHaveLength(1);
      expect(sw().querySelector('.f-gauge')).toBeNull();
      w.stop();
    });

    it('a dry day has no fact rows', async () => {
      const { w } = await start({ now: at(4, 10, 12), forecast: dryForecast(), rain: rainPayload({ '2026-12-04T12:00': [0, 0, 0, 0, 0.1] }, { '2026-12-04': [0, 0, 0, 0, 0] }) });
      expect(sw().querySelector('.sw-facts')).toBeNull();
      expect(next()).toHaveLength(3);
      w.stop();
    });

    it('a storm hour gets a ring, a missing hour shows "—"', async () => {
      const fc = dryForecast();
      fc.hourly.weather_code[idx(fc, '2026-12-04T12:00')] = 95;
      fc.hourly.temperature_2m[idx(fc, '2026-12-04T13:00')] = null;
      const { w } = await start({ now: at(4, 10, 12), forecast: fc });
      const spans = sw().querySelectorAll('.sw-next > span');
      expect([...spans].map((s) => s.classList.contains('storm'))).toEqual([false, true, false]);
      expect(spans[2].textContent).toBe('13—');
      w.stop();
    });

    it('before network time (1970) it is empty', async () => {
      const { w } = await start({ now: new Date(1970, 0, 1, 2, 0) });
      expect(sw().innerHTML).toBe('');
      w.stop();
    });
  });
});

describe('connection problem note', () => {
  const resp = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const st = (wifi, internet) => ({ wifi, internet, weather: { okAt: null, error: null } });
  const rainy = () => {
    const f = dryForecast();
    f.hourly.weather_code[idx(f, '2026-12-02T18:00')] = 63;
    return f;
  };
  const setup = () => {
    document.body.innerHTML = '<div id="weather"></div><div id="sticky" hidden></div><div id="days" hidden></div><div id="daynote" hidden></div><div id="now"></div><div id="saverwx"></div>';
    return [document.getElementById('weather'), document.getElementById('sticky'), document.getElementById('saverwx')];
  };
  // `weather` answers /api/weather, `status` /api/status (null: 404, an older kiosk); rain always fails.
  const start = (box) => {
    const [el, sticky, saver] = setup();
    const calls = [];
    const fetch = async (url) => {
      calls.push(String(url));
      if (String(url).startsWith('/api/status')) {
        return box.status ? resp(200, box.status) : resp(404, { error: 'not-found' });
      }
      if (String(url).startsWith('/api/rain')) {
        return resp(503, {});
      }
      return box.weather();
    };
    const w = startWeather(el, sticky, { fetch, now: () => at(2, 14, 10), saverEl: saver, elapsed: () => Date.now() });
    return { w, sticky, saver, calls };
  };
  const stale = (f) => () => resp(200, { fetchedAt: at(2, 11, 10).getTime(), stale: true, forecast: f });

  it('without /api/status a stale rain note shows exactly as today', async () => {
    vi.useFakeTimers();
    const { w, sticky, saver } = start({ status: null, weather: stale(rainy()) });
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(sticky.hidden).toBe(false);
    expect(sticky.classList.contains('problem')).toBe(false);
    expect(sticky.textContent).toContain('גשם מ־18:00');
    expect(saver.querySelector('.sw-problem')).toBeNull();
    expect(saver.querySelector('.sw-now')).not.toBeNull();
    w.stop();
  });

  it('no internet: silent for 2 minutes, then replaces the stale rain note; the screensaver too', async () => {
    vi.useFakeTimers();
    const { w, sticky, saver } = start({ status: st('connected', false), weather: stale(rainy()) });
    await vi.advanceTimersByTimeAsync(0);
    expect(sticky.classList.contains('problem')).toBe(false);
    expect(sticky.textContent).toContain('גשם');
    await vi.advanceTimersByTimeAsync(60 * 1000);
    expect(sticky.classList.contains('problem')).toBe(false);
    await vi.advanceTimersByTimeAsync(60 * 1000);
    expect(sticky.classList.contains('problem')).toBe(true);
    expect(sticky.hidden).toBe(false);
    expect(sticky.querySelector('span').textContent).toBe('אין אינטרנט');
    expect(sticky.querySelector('small').textContent).toBe('התחזית מלפני 3 שעות');
    expect(sticky.textContent).not.toContain('גשם');
    expect(saver.querySelector('.sw-problem').textContent).toBe('אין אינטרנטהתחזית מלפני 3 שעות');
    expect(saver.querySelector('.sw-now')).toBeNull();
    w.stop();
  });

  it('gone as soon as a fresh forecast arrives; fresh data never asks for the status', async () => {
    vi.useFakeTimers();
    const box = { status: st('connected', true), weather: stale(rainy()) };
    const { w, sticky, calls } = start(box);
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000);
    expect(sticky.querySelector('span').textContent).toBe('אין חיבור לשירות מזג האוויר');
    box.weather = () => resp(200, { fetchedAt: at(2, 14, 0).getTime(), stale: false, forecast: rainy() });
    calls.length = 0;
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(sticky.classList.contains('problem')).toBe(false);
    expect(sticky.textContent).toContain('גשם מ־18:00');
    expect(calls.some((u) => u.startsWith('/api/status'))).toBe(false);
    w.stop();
  });

  it('no Wi-Fi and no forecast at all: the note over the placeholders, no small line about the forecast', async () => {
    vi.useFakeTimers();
    const { w, sticky, saver } = start({ status: st('disconnected', false), weather: () => resp(503, { error: 'unavailable' }) });
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000);
    expect(sticky.hidden).toBe(false);
    expect(sticky.querySelector('span').textContent).toBe('אין Wi-Fi');
    expect(sticky.querySelector('small').textContent).toBe('מנסה להתחבר שוב');
    expect(sticky.querySelector('svg')).not.toBeNull();
    expect(saver.querySelector('.sw-problem span').textContent).toBe('אין Wi-Fi');
    w.stop();
  });

  it('Wi-Fi switched off says so', async () => {
    vi.useFakeTimers();
    const { w, sticky } = start({ status: st('off', false), weather: stale(rainy()) });
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000);
    expect(sticky.querySelector('small').textContent).toBe('הוויי-פיי כבוי');
    w.stop();
  });
});
