// Open-Meteo forecast helpers. Times in the forecast are local wall-clock strings
// ("2026-12-02T14:00", Asia/Jerusalem), so they are parsed as local time, never UTC.

const RAIN_CODES = (c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;

export function parseLocal(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

const TIME_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
const ARRAYS = ['time', 'temperature_2m', 'precipitation_probability', 'weather_code', 'is_day'];

function validHourly(h) {
  if (!h || !ARRAYS.every((k) => Array.isArray(h[k]) && h[k].length === h.time?.length)) return false;
  return h.time.every((t) => typeof t === 'string' && TIME_RE.test(t));
}

export async function fetchWeather({ fetch, lat, lon }) {
  try {
    const res = await fetch(`/api/weather?lat=${lat}&lon=${lon}`);
    if (!res.ok) return null;
    const body = await res.json();
    if (!body || !validHourly(body.forecast && body.forecast.hourly)) return null;
    return body;
  } catch {
    return null;
  }
}

// The five-forecast rain amounts as a rainIndex, or null when they can't be had.
export async function fetchRain({ fetch, lat, lon }) {
  try {
    const res = await fetch(`/api/rain?lat=${lat}&lon=${lon}`);
    if (!res.ok) return null;
    const body = await res.json();
    return rainIndex(body && body.forecast);
  } catch {
    return null;
  }
}

function currentIndex(times, now) {
  let found = -1;
  for (let i = 0; i < times.length; i++) {
    if (parseLocal(times[i]) <= now) found = i; else break;
  }
  // Past the end of the data: the last entry no longer describes the current hour.
  if (found >= 0 && now - parseLocal(times[found]) >= 3600000) return -1;
  return found;
}

const pad2 = (n) => String(n).padStart(2, '0');

export function hoursFrom(forecast, now, count = 8) {
  const h = forecast.hourly;
  const start = currentIndex(h.time, now);
  if (start < 0) return [];
  const out = [];
  for (let i = start; i < h.time.length && out.length < count; i++) {
    const time = parseLocal(h.time[i]);
    out.push({
      time,
      label: i === start ? 'עכשיו' : pad2(time.getHours()),
      temp: Math.round(h.temperature_2m[i]),
      code: h.weather_code[i],
      isDay: h.is_day[i] === 1,
      pop: h.precipitation_probability[i],
      storm: isStormHour(h, i),
    });
  }
  // The "now" magnet uses Open-Meteo's current conditions when they are from this hour.
  const c = forecast.current;
  if (out.length && c && typeof c.time === 'string' && typeof c.temperature_2m === 'number') {
    const ct = parseLocal(c.time);
    if (now - ct >= 0 && now - ct < 3600000) {
      out[0].temp = Math.round(c.temperature_2m);
      if (typeof c.weather_code === 'number') out[0].code = c.weather_code;
      out[0].isDay = c.is_day === 1;
    }
  }
  out[0].storm = out[0].storm || isThunder(out[0].code);
  return out;
}

export const STORM_GUST = 50; // km/h
const isThunder = (c) => c >= 95 && c <= 99;
const gustAt = (h, i) => (Array.isArray(h.wind_gusts_10m) && typeof h.wind_gusts_10m[i] === 'number' ? h.wind_gusts_10m[i] : null);
function isStormHour(h, i) {
  const g = gustAt(h, i);
  return isThunder(h.weather_code[i]) || (g !== null && g >= STORM_GUST);
}

// A storm in the hours left today (from the current hour until 23:00): thunder (codes 95–99) or wind
// gusts of 50 km/h or more. Returns { start, thunder, gust } — start is the first stormy hour, thunder
// whether any of those hours has thunder, gust the strongest gust (km/h, rounded) when it reaches 50,
// else null — or null when no storm is left today. Old payloads without gusts only see thunder.
export function stormAlert(forecast, now) {
  const h = forecast && forecast.hourly;
  if (!h) return null;
  const start = currentIndex(h.time, now);
  if (start < 0) return null;
  let first = null;
  let thunder = false;
  let gust = null;
  for (let i = start; i < h.time.length; i++) {
    const time = parseLocal(h.time[i]);
    if (time.getDate() !== now.getDate() || time.getMonth() !== now.getMonth()) break;
    const g = gustAt(h, i);
    if (isThunder(h.weather_code[i])) thunder = true;
    if (g !== null && g >= STORM_GUST && (gust === null || g > gust)) gust = g;
    if (first === null && isStormHour(h, i)) first = time;
  }
  return first ? { start: first, thunder, gust: gust === null ? null : Math.round(gust) } : null;
}

// The rainy hours from the current hour until 23:00 today (chance ≥ 50% or a rain code): [{ time, pop }].
export function rainHours(forecast, now) {
  const h = forecast.hourly;
  const start = currentIndex(h.time, now);
  const out = [];
  if (start < 0) return out;
  for (let i = start; i < h.time.length; i++) {
    const time = parseLocal(h.time[i]);
    if (time.getDate() !== now.getDate() || time.getMonth() !== now.getMonth()) break;
    if (h.precipitation_probability[i] >= 50 || RAIN_CODES(h.weather_code[i])) out.push({ time, pop: h.precipitation_probability[i] });
  }
  return out;
}

// First rainy hour from the current hour until 23:00 today; null if none.
export function rainAlert(forecast, now) {
  const first = rainHours(forecast, now)[0];
  return first ? first.time : null;
}

const WEEKDAY = new Intl.DateTimeFormat('he-IL', { weekday: 'long' });
const DAY_MONTH = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' });

// The next days from the daily block: [{ key, label, date, code, max, min, pop }]. Today is "היום",
// tomorrow "מחר". Days before today are skipped; missing fields give null.
export function daysFrom(forecast, now) {
  const d = forecast && forecast.daily;
  if (!d || !Array.isArray(d.time)) return [];
  const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const pick = (arr, i) => (Array.isArray(arr) && typeof arr[i] === 'number' ? arr[i] : null);
  const out = [];
  d.time.forEach((t, i) => {
    if (typeof t !== 'string' || t < today) return;
    const date = parseLocal(`${t}T12:00`);
    const n = out.length;
    out.push({
      key: t,
      label: n === 0 ? 'היום' : n === 1 ? 'מחר' : WEEKDAY.format(date),
      weekday: WEEKDAY.format(date),
      date: DAY_MONTH.format(date),
      dow: date.getDay(),
      code: pick(d.weather_code, i),
      max: pick(d.temperature_2m_max, i),
      min: pick(d.temperature_2m_min, i),
      pop: pick(d.precipitation_probability_max, i),
      uv: pick(d.uv_index_max, i),
      sunrise: typeof (d.sunrise || [])[i] === 'string' ? d.sunrise[i].slice(11, 16) : null,
      sunset: typeof (d.sunset || [])[i] === 'string' ? d.sunset[i].slice(11, 16) : null,
    });
  });
  return out;
}

// A short dressing hint for the little one from today's forecast, or null.
export function dayHint(forecast, now) {
  const today = daysFrom(forecast, now)[0];
  if (!today) return null;
  if (today.min !== null && today.min <= 12) return 'קר היום: מעיל וכובע לקטנה';
  if (today.max !== null && today.max >= 30) return 'חם היום: הרבה מים וכובע';
  if (today.uv !== null && today.uv >= 6) return 'שמש חזקה: קרם הגנה וכובע';
  if (today.pop !== null && today.pop < 20 && today.max !== null && today.max >= 20) return 'יום טוב לתלות כביסה';
  return null;
}

// Sunrise and sunset inside the hourly row: [{ type: 'sunrise'|'sunset', time, label: 'HH:MM', after }],
// where `after` is the index of the hour magnet the marker follows (the hour the event falls in).
// An event earlier in the current hour has already happened and is left out.
export function sunEvents(forecast, now, hours) {
  const d = forecast && forecast.daily;
  if (!d || !hours.length) return [];
  const out = [];
  for (const type of ['sunrise', 'sunset']) {
    for (const s of Array.isArray(d[type]) ? d[type] : []) {
      if (typeof s !== 'string' || !TIME_RE.test(s)) continue;
      const time = parseLocal(s);
      if (time < now) continue;
      const after = hours.findIndex((h) => time >= h.time && time - h.time < 3600000);
      if (after >= 0) out.push({ type, time, label: `${pad2(time.getHours())}:${pad2(time.getMinutes())}`, after });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

// The longest stretch of at least 2 hours, from the current hour until 20:00 today, that is dry
// (rain chance under 30%, no rain code) and comfortable (14–30°, and UV under 6 between 11:00 and
// 15:00 when the hourly UV is known). Returns { start, end } (end = the hour after the last good
// one) or null. The earliest stretch wins a tie.
export function bestTimeOut(forecast, now) {
  const h = forecast && forecast.hourly;
  if (!h) return null;
  const start = currentIndex(h.time, now);
  if (start < 0) return null;
  const uv = Array.isArray(h.uv_index) ? h.uv_index : [];
  let best = null;
  let runStart = null;
  let i = start;
  for (; i < h.time.length; i++) {
    const t = parseLocal(h.time[i]);
    if (t.getDate() !== now.getDate() || t.getHours() >= 20) break;
    const hour = t.getHours();
    const temp = h.temperature_2m[i];
    const good = h.precipitation_probability[i] < 30 && !RAIN_CODES(h.weather_code[i])
      && temp >= 14 && temp <= 30
      && !(hour >= 11 && hour < 15 && typeof uv[i] === 'number' && uv[i] >= 6);
    if (good && runStart === null) runStart = i;
    if (!good && runStart !== null) {
      if (i - runStart >= 2 && (!best || i - runStart > best[1] - best[0])) best = [runStart, i];
      runStart = null;
    }
  }
  if (runStart !== null && i - runStart >= 2 && (!best || i - runStart > best[1] - best[0])) best = [runStart, i];
  if (!best) return null;
  const s = parseLocal(h.time[best[0]]);
  return { start: s, end: new Date(s.getTime() + (best[1] - best[0]) * 3600000) };
}

// The evening starts at today's sunset (from the daily block), or at 17:00 when it is missing.
function eveningStart(forecast, now) {
  const d = forecast && forecast.daily;
  const key = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const i = d && Array.isArray(d.time) ? d.time.indexOf(key) : -1;
  const s = i >= 0 && Array.isArray(d.sunset) ? d.sunset[i] : null;
  if (typeof s === 'string' && TIME_RE.test(s)) return parseLocal(s);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 17);
}

// The label under the hours. By day today's range ("היום 13°–17°"); from sunset (17:00 without
// data) and before 05:00, tonight's low from the hourly data until 06:00 ("הלילה עד 11°"). '' without data.
export const isNightPart = (forecast, now) => now >= eveningStart(forecast, now) || now.getHours() < 5;
const nightEnd = (now) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() >= 5 ? 1 : 0), 6);

export function rangeLabel(forecast, now) {
  if (isNightPart(forecast, now)) {
    const h = forecast && forecast.hourly;
    const start = h ? currentIndex(h.time, now) : -1;
    if (start < 0) return '';
    const end = nightEnd(now);
    let low = null;
    for (let i = start; i < h.time.length && parseLocal(h.time[i]) <= end; i++) {
      const v = h.temperature_2m[i];
      if (typeof v === 'number' && (low === null || v < low)) low = v;
    }
    return low === null ? '' : `הלילה עד ${Math.round(low)}°`;
  }
  const d = daysFrom(forecast, now)[0];
  return d && d.min !== null && d.max !== null ? `היום ${Math.round(d.min)}°–${Math.round(d.max)}°` : '';
}

// Day `n` (0 = today) hour by hour, from the hourly block, read straight from the local time strings
// so a DST day keeps exactly the hours the data gives (23 or 25). Returns { slots, missing } where
// slots run in clock order, one per hour 00–23 plus any repeated hour:
//   { hour, label, temp, code, isDay, pop, storm } for an hour with data,
//   the same plus past: true for an hour of today before the current one, and now: true for the
//   current hour,
//   { hour, missing: true } for an hour the data doesn't have (or has without a temperature), past or not.
// `missing` counts the missing slots.
export function dayHours(forecast, now, n) {
  const h = forecast && forecast.hourly;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  const key = `${day.getFullYear()}-${pad2(day.getMonth() + 1)}-${pad2(day.getDate())}`;
  const byHour = Array.from({ length: 24 }, () => []);
  const cur = h && n === 0 ? currentIndex(h.time, now) : -1;
  if (h && Array.isArray(h.time)) {
    h.time.forEach((t, i) => {
      if (typeof t !== 'string' || t.slice(0, 10) !== key) return;
      const hour = Number(t.slice(11, 13));
      if (!(hour >= 0 && hour < 24)) return;
      const temp = h.temperature_2m[i];
      if (typeof temp !== 'number') { byHour[hour].push({ hour, missing: true }); return; }
      byHour[hour].push({
        hour,
        label: pad2(hour),
        temp: Math.round(temp),
        code: h.weather_code[i],
        isDay: h.is_day[i] === 1,
        pop: typeof h.precipitation_probability[i] === 'number' ? h.precipitation_probability[i] : 0,
        storm: isStormHour(h, i),
        ...(n === 0 && (cur < 0 || i < cur) ? { past: true } : {}),
        ...(n === 0 && i === cur ? { now: true } : {}),
      });
    });
  }
  const slots = [];
  byHour.forEach((list, hour) => {
    if (list.length) slots.push(...list);
    else slots.push({ hour, missing: true });
  });
  return { slots, missing: slots.filter((s) => s.missing).length };
}

// ---------- rain amounts from five forecasts (the kiosk's /api/rain) ----------
// Open-Meteo gives one array per forecast: `precipitation_<model>` by hour and
// `precipitation_sum_<model>` by day, in mm. A null or a missing key leaves that forecast out.

const WET_MM = 0.2;
const MM = ' מ״מ';

export const hourKey = (t) => `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}T${pad2(t.getHours())}:00`;
export const dayKey = (t) => hourKey(t).slice(0, 10);

const modelKeys = (block, prefix, skip) => (block && Array.isArray(block.time)
  ? Object.keys(block).filter((k) => k.startsWith(prefix) && !(skip && k.startsWith(skip)) && Array.isArray(block[k]))
  : []);

function collect(block, keys) {
  const out = new Map();
  if (!keys.length) return out;
  block.time.forEach((t, i) => {
    if (typeof t !== 'string' || out.has(t)) return;
    out.set(t, keys.map((k) => block[k][i]).filter((v) => typeof v === 'number' && Number.isFinite(v)));
  });
  return out;
}

// { hours, days }: maps from the time strings ("2026-12-04T10:00", "2026-12-04") to the values of the
// forecasts that have one. null when the payload has no per-forecast amounts at all.
export function rainIndex(rf) {
  const hourKeys = modelKeys(rf && rf.hourly, 'precipitation_', 'precipitation_probability');
  const dayKeys = modelKeys(rf && rf.daily, 'precipitation_sum_', null);
  if (!hourKeys.length && !dayKeys.length) return null;
  return { hours: collect(rf.hourly, hourKeys), days: collect(rf.daily, dayKeys) };
}

function median(values) {
  const s = values.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// The drops for one hour: { count: 0–3, sure }. Level from the middle forecast (0.2 / 1 / 4 mm),
// sure when at least 4 in 5 forecasts expect 0.2 mm or more. A dry middle with some wet forecasts
// and a chance of 30% or more still gets one hollow drop.
export function hourDrops(values, pop) {
  const none = { count: 0, sure: false };
  if (!values || !values.length) return none;
  const mid = median(values);
  const wet = values.filter((v) => v >= WET_MM).length;
  const level = mid < WET_MM ? 0 : mid < 1 ? 1 : mid < 4 ? 2 : 3;
  if (level >= 1) return { count: level, sure: wet >= 0.8 * values.length };
  if (wet >= 1 && typeof pop === 'number' && pop >= 30) return { count: 1, sure: false };
  return none;
}

// One day's total from its forecasts: { median, min, max, first, second } with the two lines of text
// ("כ־21 מ״מ" / "בין 12 ל־33 מ״מ"), or null when no forecast reaches 1 mm or there is no data.
export function dayRain(values) {
  if (!values || !values.length) return null;
  const s = values.slice().sort((a, b) => a - b);
  const mid = median(s);
  const min = s[0];
  const max = s[s.length - 1];
  if (max < 1) return null;
  const r = Math.round;
  let first;
  let second = '';
  if (mid >= 1 && min >= 1) { first = `כ־${r(mid)}${MM}`; second = `בין ${r(min)} ל־${r(max)}${MM}`; }
  else if (mid >= 1) { first = `אולי כ־${r(mid)}${MM}`; second = `עד ${r(max)}${MM}`; }
  else if (max >= 5) { first = 'אולי גשם'; second = `עד ${r(max)}${MM}`; }
  else first = 'אולי טפטוף';
  return { median: mid, min, max, first, second };
}

// The rain still to come tonight: the sum of the hourly middle values from the next hour until 06:00,
// or null outside the evening (from sunset, and before 05:00) or without data.
export function nightRain(index, forecast, now) {
  if (!isNightPart(forecast, now)) return null;
  return rainSum(index, now, nightEnd(now));
}

// The sum of the hourly middle values from the hour after `now` until `end` (inclusive), or null
// without data.
function rainSum(index, now, end) {
  if (!index) return null;
  let sum = 0;
  let any = false;
  for (let t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1); t <= end; t = new Date(t.getTime() + 3600000)) {
    const v = index.hours.get(hourKey(t));
    if (v && v.length) { sum += median(v); any = true; }
  }
  return any ? sum : null;
}

// The screensaver's weather. The span is the rest of today (until 23:00) by day, and from the
// evening start (or before 05:00) until 06:00. Returns null without a current hour, else
// { code, isDay, temp, pop, mm, next }: pop is the highest chance from the current hour to the end
// of the span, mm the rain still to come in it (null without rain data), next the three hours after
// this one as { label, code, isDay, temp, storm } or { label, missing: true }.
export function saverWeather(forecast, rain, now) {
  const cur = hoursFrom(forecast, now, 1)[0];
  if (!cur) return null;
  const h = forecast.hourly;
  const end = isNightPart(forecast, now) ? nightEnd(now) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23);
  let pop = null;
  for (let i = currentIndex(h.time, now); i < h.time.length && parseLocal(h.time[i]) <= end; i++) {
    const p = h.precipitation_probability[i];
    if (typeof p === 'number' && (pop === null || p > pop)) pop = p;
  }
  const next = [1, 2, 3].map((k) => {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + k);
    const i = h.time.indexOf(hourKey(t));
    const label = pad2(t.getHours());
    if (i < 0 || typeof h.temperature_2m[i] !== 'number') return { label, missing: true };
    return { label, code: h.weather_code[i], isDay: h.is_day[i] === 1, temp: Math.round(h.temperature_2m[i]), storm: isStormHour(h, i) };
  });
  return { code: cur.code, isDay: cur.isDay, temp: cur.temp, pop, mm: rainSum(rain, now, end), next };
}

// "כ־21 מ״מ" for an amount from 1 mm, else ''.
export const mmText = (v) => (typeof v === 'number' && v >= 1 ? `כ־${Math.round(v)}${MM}` : '');
