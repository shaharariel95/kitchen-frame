import {
  fetchWeather, fetchRain, hoursFrom, rainAlert, rainHours, daysFrom, dayHint, sunEvents, bestTimeOut, stormAlert, rangeLabel, dayHours,
  hourDrops, dayRain, nightRain, isNightPart, mmText, hourKey, saverWeather,
} from '../weather.js';
import { iconFor, UMBRELLA_SVG, SUN_SMALL_SVG, PROBLEM_SVG } from '../icons.js';
import { fetchStatus, brokenLink, problemNote } from '../connection.js';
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

// The big "now" magnet beside the clock: label, icon and temperature (the first hour magnet and
// the weather note show the rain), and the storm ring.
function nowHtml(h) {
  if (!h) return '<span>עכשיו</span><b>—</b>';
  return `<span>עכשיו</span>${iconFor(h.code, h.isDay)}<b>${h.temp}°</b>`;
}

// Rain amounts (`rain`, a rainIndex from the five forecasts) are optional everywhere: without them
// every view looks as it did before they existed.
const DROP = '<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 1.5C4.3 4.4 1.6 7.6 1.6 10.4a4.4 4.4 0 0 0 8.8 0C10.4 7.6 7.7 4.4 6 1.5z" stroke-linejoin="round"/></svg>';
const dropsHtml = (d) => `<span class="drops${d.sure ? '' : ' maybe'}">${DROP.repeat(d.count)}</span>`;
const dayRainOf = (rain, key) => (rain ? dayRain(rain.days.get(key)) : null);

// A rain gauge: dark water up to the likely total, a pale band up to the most any forecast expects,
// ticks at 5, 10 and 20 mm. Square-root scale, full at 40 mm.
const gaugeH = (v) => Math.round(62 * Math.sqrt(Math.min(Math.max(v, 0), 40) / 40));
const gaugeHtml = (r) => `<span class="gauge"><i class="band" style="height:${gaugeH(r.max)}px"></i><i class="water" style="height:${gaugeH(r.median)}px"></i>` +
  [5, 10, 20].map((v) => `<i class="tick" style="bottom:${gaugeH(v)}px"></i>`).join('') + '</span>';

// Tomorrow as one big magnet (also in the evening).
const SHORT_DAY = (label) => label.replace(/^יום /, '');
function dayMagnetsHtml(days, rain) {
  return days.slice(1, 2).map((d) => {
    const level = d.pop !== null && d.pop >= 10 ? `<i class="level" style="height:${Math.min(100, d.pop)}%"></i>` : '';
    const r = dayRainOf(rain, d.key);
    return `<div class="day-magnet d1${rain ? ' rain' : ''}">${level}<span class="dm-name">מחר</span><span class="dm-date">${SHORT_DAY(d.weekday)}, ${d.date}</span>` +
      `${d.code === null ? '' : iconFor(d.code, true)}` +
      `<span class="dm-temp">${deg(d.max)}<small>${deg(d.min)}</small></span>` +
      `<span class="dm-rain">${d.pop === null ? '' : d.pop >= 10 ? `גשם ${d.pop}%` : 'יבש'}</span>` +
      `${r ? `<span class="dm-mm">${r.first}</span>` : ''}</div>`;
  }).join('');
}

// Each magnet fills from the bottom up to its rain chance (from 10%); the number shows from 30%.
// With rain amounts, a row of drops sits above the number and keeps its place when empty.
// Sunrise/sunset markers sit between the hours they fall in and don't count as magnets.
function magnetsHtml(hours, events = [], rain = null) {
  const items = [];
  // An event in the current hour sits at the start of the row (the "now" magnet is elsewhere).
  for (const e of events) if (e.after === -1) items.push(sunMark(e));
  hours.forEach((h, i) => {
    const level = h.pop >= 10 ? `<i class="level" style="height:${Math.min(100, h.pop)}%"></i>` : '';
    const drops = rain ? dropsHtml(hourDrops(rain.hours.get(hourKey(h.time)), h.pop)) : '';
    items.push(`<div class="magnet${h.storm ? ' storm' : ''}">${level}<span>${h.label}</span>${iconFor(h.code, h.isDay)}<b>${h.temp}\u00b0</b>${drops}<i class="pop">${h.pop >= 30 ? `${h.pop}%` : '\u00a0'}</i></div>`);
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

// The next days as one big index card in overlayEl (same card as the recipe steps). Tapping a day
// calls onDay(n) (n = 0 for today). With rain amounts, each day gets a gauge and its two lines.
function rainAmountHtml(r) {
  if (!r) return '<span class="day-amt"></span>';
  return `<span class="day-amt">${gaugeHtml(r)}<span class="amt-tx"><b${r.first.startsWith('אולי') ? ' class="maybe"' : ''}>${r.first}</b>` +
    `${r.second ? `<small>${r.second}</small>` : ''}</span></span>`;
}

function openDays(overlayEl, days, onDay = () => {}, rain = null) {
  const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };
  overlayEl.innerHTML =
    `<div class="steps-card days-card${rain ? ' rain' : ''}"><button class="close" type="button">סגירה</button>` +
    '<p class="steps-title">התחזית לימים הקרובים</p>' +
    (days[0].sunrise ? `<p class="steps-count">זריחה ${days[0].sunrise}, שקיעה ${days[0].sunset}</p>` : '') +
    '<div class="days">' +
    days.map((d, n) =>
      `<div class="day${d.dow >= 5 ? ' weekend' : ''}" data-n="${n}" role="button"><span class="day-name">${d.label}<small>${d.date}</small></span>` +
      `${d.code === null ? '' : iconFor(d.code, true)}` +
      `<span class="day-temp"><b>${deg(d.max)}</b> ${deg(d.min)}</span>` +
      `<span class="day-rain">${d.pop === null ? '' : `גשם ${d.pop}%`}</span>` +
      `${rain ? rainAmountHtml(dayRainOf(rain, d.key)) : ''}` +
      `<span class="day-uv">${d.uv !== null && d.uv >= 6 ? `UV ${Math.round(d.uv)}` : ''}</span></div>`).join('') +
    '</div></div>';
  overlayEl.querySelector('.close').addEventListener('click', close);
  overlayEl.querySelectorAll('.day').forEach((row) => row.addEventListener('click', () => onDay(Number(row.dataset.n))));
  overlayEl.hidden = false;
}

// One small hour magnet in the day card: rain fill from 10%, the % from 30% (its place kept), the
// storm ring, and a darker shade for the night hours. Earlier hours of today are faded and lose the
// storm ring; the current hour has a yellow outline. With rain amounts the drops sit beside the %.
function hourCellHtml(s, rain, day) {
  if (s.missing) return `<div class="hc"><span>${pad2(s.hour)}</span><b>—</b></div>`;
  const level = s.pop >= 10 ? `<i class="level" style="height:${Math.min(100, s.pop)}%"></i>` : '';
  const cls = `${s.isDay ? '' : ' n'}${s.past ? ' past' : s.storm ? ' storm' : ''}${s.now ? ' now' : ''}`;
  const pop = `<i class="pop">${s.pop >= 30 ? `${s.pop}%` : ' '}</i>`;
  const last = rain ? `<span class="ln">${dropsHtml(hourDrops(rain.hours.get(`${day}T${pad2(s.hour)}:00`), s.pop))}${pop}</span>` : pop;
  return `<div class="hc${cls}">${level}<span>${s.label}</span>` +
    `${iconFor(s.code, s.isDay)}<b>${s.temp}°</b>${last}</div>`;
}

// Day n hour by hour, in the same overlay card: title and summary, כל השבוע / סגירה, 24 hours in
// three rows of 8 (a 25-hour day gets rows of 9), and a button per day to switch in place.
function openDay(overlayEl, forecast, t, days, n, onWeek, rain = null) {
  const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };
  const d = days[n];
  const { slots } = dayHours(forecast, t, n);
  const temps = d.max === null || d.min === null ? '' : `${deg(d.max)} / ${deg(d.min)}`;
  const amount = dayRainOf(rain, d.key);
  const wet = [d.pop !== null && d.pop >= 30 ? `גשם ${d.pop}%` : '', amount ? amount.first : ''].filter(Boolean).join(', ');
  const sum = wet ? `<em>${wet}</em>` : '';
  overlayEl.innerHTML =
    `<div class="dh-card${rain ? ' rain' : ''}"><div class="dh-top">` +
    `<span class="dh-title">${SHORT_DAY(d.weekday)}, ${d.date}</span>` +
    `<span class="dh-sum">${temps}${temps && sum ? ', ' : ''}${sum}</span><span class="dh-gap"></span>` +
    '<button class="dh-btn week" type="button">כל השבוע</button><button class="dh-btn close" type="button">סגירה</button></div>' +
    `<div class="dh-grid" style="grid-template-columns:repeat(${Math.ceil(slots.length / 3)},1fr)">${slots.map((s) => hourCellHtml(s, rain, d.key)).join('')}</div>` +
    `<div class="dh-tabs">${days.map((x, k) => `<button type="button" class="dh-tab${k === n ? ' on' : ''}" data-n="${k}">${k < 2 ? x.label : SHORT_DAY(x.weekday)}</button>`).join('')}</div>` +
    '</div>';
  overlayEl.querySelector('.close').addEventListener('click', close);
  overlayEl.querySelector('.week').addEventListener('click', onWeek);
  overlayEl.querySelectorAll('.dh-tab').forEach((b) => b.addEventListener('click', () => openDay(overlayEl, forecast, t, days, Number(b.dataset.n), onWeek, rain)));
  overlayEl.hidden = false;
}

// The screensaver's weather: the sky and temperature now, a drop with the highest chance (from 30%)
// and a gauge with the rain still to come (from 1 mm), then the next three hours.
const FACT_DROP = '<svg class="f-drop" viewBox="0 0 12 16" aria-hidden="true"><path d="M6 1.5C4.3 4.4 1.6 7.6 1.6 10.4a4.4 4.4 0 0 0 8.8 0C10.4 7.6 7.7 4.4 6 1.5z"/></svg>';
const FACT_GAUGE = '<svg class="f-gauge" viewBox="0 0 24 32" aria-hidden="true"><path class="tube" d="M5 2v24a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V2"/>' +
  '<path class="water" d="M7.5 15h9v11a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 26z"/><path class="tick" d="M14 8h5M14 13h5"/></svg>';
function saverHtml(w) {
  if (!w) return '';
  const mm = mmText(w.mm);
  const facts = (w.pop !== null && w.pop >= 30 ? `<span class="fact">${FACT_DROP}${w.pop}%</span>` : '') +
    (mm ? `<span class="fact">${FACT_GAUGE}${mm}</span>` : '');
  const next = w.next.map((n) => (n.missing
    ? `<span><b>${n.label}</b><i>—</i></span>`
    : `<span${n.storm ? ' class="storm"' : ''}><b>${n.label}</b>${iconFor(n.code, n.isDay)}<i>${n.temp}°</i></span>`)).join('');
  return `<div class="sw-now">${iconFor(w.code, w.isDay)}<b>${w.temp}°</b></div>` +
    (facts ? `<div class="sw-facts">${facts}</div>` : '') + `<div class="sw-next">${next}</div>`;
}

// The screensaver's weather when a connection problem stops the forecast.
const saverProblemHtml = (p) => `<div class="sw-problem ${p.icon}">${PROBLEM_SVG[p.icon]}<span>${p.big}</span>` +
  `${p.small ? `<small>${p.small}</small>` : ''}</div>`;

// Renders the hourly magnets into `el`, the storm/rain note (or a connection problem) into
// `stickyEl`, tomorrow into `daysEl`, everything else (holiday, best time out, hint, birthday)
// into `dayEl` and the screensaver's weather into `saverEl`; refreshes every 10 min.
// `elapsed` is a clock that doesn't jump when network time arrives (for the problem's 2 minutes).
export function startWeather(el, stickyEl, {
  fetch = window.fetch.bind(window), now = () => new Date(), overlayEl = null, daysEl = null, dayEl = null, nowEl = null, saverEl = null, birth = BIRTH,
  elapsed = () => performance.now(),
} = {}) {
  let timer = null;
  let stopped = false;
  let failures = 0;
  let last = null; // last good payload
  let amounts = null; // last good rain amounts from the five forecasts (a rainIndex)
  let lastStale = false;
  let scrolledAt = 0;
  let summaryText = '';
  let status = null; // the kiosk's /api/status, read only while the forecast isn't fresh
  let problemSince = null;

  function problem(stale, t) {
    const fresh = !!last && !stale;
    if (!brokenLink(status, fresh)) {
      problemSince = null;
      return null;
    }
    if (problemSince === null) {
      problemSince = elapsed();
    }
    return problemNote({ status, fresh, lastedMs: elapsed() - problemSince, fetchedAt: last ? last.fetchedAt : null, now: t });
  }

  function showProblem(p) {
    stickyEl.classList.remove('storm');
    stickyEl.classList.add('problem');
    stickyEl.innerHTML = `${PROBLEM_SVG[p.icon]}<span>${p.big}</span>${p.small ? `<small>${p.small}</small>` : ''}`;
    stickyEl.hidden = false;
  }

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
    stickyEl.classList.remove('storm', 'problem');
    if (daysEl) { daysEl.hidden = true; daysEl.innerHTML = ''; }
  }

  function render(stale) {
    const t = now();
    lastStale = stale;
    const trouble = problem(stale, t);
    if (!last || !isClockValid(t)) { // nothing yet, or the 1970 clock before network time
      el.innerHTML = `<div class="magnets">${placeholders()}</div>`;
      if (nowEl) { nowEl.innerHTML = nowHtml(null); nowEl.classList.remove('storm'); }
      if (saverEl) saverEl.innerHTML = trouble ? saverProblemHtml(trouble) : '';
      hideAll();
      if (trouble) {
        showProblem(trouble);
      }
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
    if (saverEl) saverEl.innerHTML = trouble ? saverProblemHtml(trouble) : saverHtml(saverWeather(last.forecast, amounts, t));
    const ago = stale ? `<span class="updated">${agoText(t.getTime() - last.fetchedAt)}</span>` : '';
    // Keep the user's sideways scroll while they are using it; drift back to "now" after 30 s.
    const prev = el.querySelector('.magnets');
    const keep = prev && Date.now() - scrolledAt < 30000 ? prev.scrollLeft : 0;
    if (nowEl) {
      nowEl.innerHTML = nowHtml(hours[0]);
      nowEl.classList.toggle('storm', !!(hours[0] && hours[0].storm));
    }
    const events = sunEvents(last.forecast, t, hours).map((e) => ({ ...e, after: e.after - 1 }));
    el.innerHTML = `<div class="magnets${amounts ? ' rain' : ''}">${hours.length > 1 ? magnetsHtml(hours.slice(1), events, amounts) : placeholders()}</div><div class="meta">${range}<span class="hdate">${formatHebrewCalendar(t)}</span>${ago}</div>`;
    const row = el.querySelector('.magnets');
    row.scrollLeft = keep;
    row.addEventListener('scroll', () => { scrolledAt = Date.now(); }, { passive: true });
    if (daysEl) {
      daysEl.innerHTML = dayMagnetsHtml(days, amounts);
      daysEl.hidden = days.length < 2;
    }
    const sun = days[0] && days[0].sunset ? days[0].sunset.split(':') : null;
    dayNote(t, last.forecast, sun ? new Date(t.getFullYear(), t.getMonth(), t.getDate(), +sun[0], +sun[1]) : null);
    // The weather note: a storm first, else rain; hidden otherwise.
    const storm = stormAlert(last.forecast, t);
    const rainy = rainHours(last.forecast, t);
    const rain = rainy.length ? rainy[0].time : null;
    // Today's likely total, and in the evening what is still to come tonight ('' under 1 mm).
    const todayMm = days[0] ? mmText((dayRainOf(amounts, days[0].key) || {}).median) : '';
    const nightMm = isNightPart(last.forecast, t) ? mmText(nightRain(amounts, last.forecast, t)) : null;
    const amountLine = nightMm === null ? (todayMm ? `${todayMm} היום` : '') : (nightMm ? `עוד ${nightMm} הלילה` : '');
    if (trouble) {
      showProblem(trouble);
      return;
    }
    stickyEl.classList.remove('problem');
    stickyEl.classList.toggle('storm', !!storm);
    if (storm) {
      const when = storm.start.getHours() === t.getHours() ? 'עכשיו' : `מ־${pad2(storm.start.getHours())}:00`;
      let line = storm.gust ? `משבים עד ${storm.gust} קמ״ש` : '';
      if (storm.thunder && amountLine) line = amountLine;
      stickyEl.innerHTML = `${iconFor(95, true)}<span>${storm.thunder ? 'סופת ברקים' : 'רוח חזקה'} ${when}</span>` +
        (line ? `<small>${line}</small>` : '');
      stickyEl.hidden = false;
    } else if (rain) {
      // With the five forecasts: no solid drops in the rainy hours means it is only a maybe.
      const sure = amounts && rainy.some((r) => { const d = hourDrops(amounts.hours.get(hourKey(r.time)), r.pop); return d.count > 0 && d.sure; });
      const maybe = amounts && !sure;
      const at = rain.getHours() === t.getHours() ? 'עכשיו' : `מ־${pad2(rain.getHours())}:00`;
      const text = maybe ? `אולי טפטוף ${at}` : rain.getHours() === t.getHours() ? 'יורד גשם עכשיו' : `גשם ${at}`;
      stickyEl.innerHTML = `${UMBRELLA_SVG}<span>${text}</span>` + (sure && amountLine ? `<small>${amountLine}</small>` : '');
      stickyEl.hidden = false;
    } else {
      stickyEl.hidden = true;
    }
  }

  async function tick() {
    let delay = RETRY_FIRST_MS;
    try {
      // The rain amounts come separately; when they fail the last good ones stay (or none at all).
      const [data, rainData] = await Promise.all([
        fetchWeather({ fetch, lat: LOCATION.lat, lon: LOCATION.lon }),
        fetchRain({ fetch, lat: LOCATION.lat, lon: LOCATION.lon }),
      ]);
      if (stopped) return;
      if (rainData) amounts = rainData;
      status = data && data.stale === false ? null : await fetchStatus({ fetch });
      if (stopped) {
        return;
      }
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

  // Tapping the weather opens the next days (a sideways scroll of the magnets is not a tap); a day
  // there opens it hour by hour.
  if (overlayEl) {
    const week = () => {
      const t = now();
      if (!last || !isClockValid(t)) return;
      const forecast = last.forecast;
      const days = daysFrom(forecast, t);
      const rain = amounts;
      if (days.length) openDays(overlayEl, days, (n) => openDay(overlayEl, forecast, t, days, n, week, rain), rain);
    };
    const open = () => { if (overlayEl.hidden) week(); };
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
