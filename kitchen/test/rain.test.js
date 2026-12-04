import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { rainIndex, hourDrops, dayRain, nightRain, mmText } from '../src/weather.js';

const rf = JSON.parse(fs.readFileSync('dev/fixtures/rain.json', 'utf8'));
const idx = rainIndex(rf);
const S = ' '; // between the number and מ״מ

const drops = (key, pop) => hourDrops(idx.hours.get(key), pop);

describe('rain by the hour (five forecasts, 4 December)', () => {
  it('05:00: a dry middle, 1 of 5 wet and 30% gives one hollow drop', () => {
    expect(drops('2026-12-04T05:00', 30)).toEqual({ count: 1, sure: false });
    expect(drops('2026-12-04T05:00', 29)).toEqual({ count: 0, sure: false });
  });
  it('07:00: middle 0.5 mm but only 3 of 5 wet gives one hollow drop', () => {
    expect(drops('2026-12-04T07:00', 58)).toEqual({ count: 1, sure: false });
  });
  it('08:00: 4 of 5 wet gives one solid drop', () => {
    expect(drops('2026-12-04T08:00', 85)).toEqual({ count: 1, sure: true });
  });
  it('10:00 and 21:00: two solid drops', () => {
    expect(drops('2026-12-04T10:00', 100)).toEqual({ count: 2, sure: true });
    expect(drops('2026-12-04T21:00', 90)).toEqual({ count: 2, sure: true });
  });
  it('levels: under 0.2, to 1, to 4, from 4 mm', () => {
    expect(hourDrops([0.1, 0.1, 0.1], 100).count).toBe(0);
    expect(hourDrops([0.2, 0.2, 0.2], 100).count).toBe(1);
    expect(hourDrops([1, 1, 1], 100).count).toBe(2);
    expect(hourDrops([3.99, 4, 4], 100).count).toBe(3);
  });
  it('an even number of forecasts uses the mean of the two middle values', () => {
    expect(hourDrops([0, 0.1, 0.3, 5], 50)).toEqual({ count: 1, sure: false }); // middle 0.2
    expect(hourDrops([0.5, 0.9, 1.1, 2], 50)).toEqual({ count: 2, sure: true }); // middle 1.0, 4 of 4
    expect(hourDrops([0.1, 0.5, 0.9, 1.1], 50)).toEqual({ count: 1, sure: false }); // 3 of 4 wet
  });
  it('a null or a missing forecast is left out, never read as 0', () => {
    const one = rainIndex({ hourly: { time: ['2026-12-04T10:00'], precipitation_a: [1.2], precipitation_b: [null], precipitation_c: [1.4] } });
    expect(one.hours.get('2026-12-04T10:00')).toEqual([1.2, 1.4]);
    expect(hourDrops(one.hours.get('2026-12-04T10:00'), 90)).toEqual({ count: 2, sure: true });
  });
  it('no values: no drops', () => {
    expect(hourDrops(undefined, 90)).toEqual({ count: 0, sure: false });
    expect(hourDrops([], 90)).toEqual({ count: 0, sure: false });
  });
  it('the per-forecast chance in the payload is not read as an amount', () => {
    expect(idx.hours.get('2026-12-04T10:00')).toHaveLength(5);
  });
});

describe('rain by the day', () => {
  const day = (k) => dayRain(idx.days.get(k));
  const lines = (r) => (r ? [r.first, r.second] : null);
  it('4 December: about 21, between 12 and 33', () => {
    expect(lines(day('2026-12-04'))).toEqual([`כ־21${S}מ״מ`, `בין 12 ל־33${S}מ״מ`]);
  });
  it('5 December: about 5, between 1 and 11', () => {
    expect(lines(day('2026-12-05'))).toEqual([`כ־5${S}מ״מ`, `בין 1 ל־11${S}מ״מ`]);
  });
  it('8 December: four forecasts, maybe about 4, up to 8', () => {
    expect(idx.days.get('2026-12-08')).toHaveLength(4);
    expect(lines(day('2026-12-08'))).toEqual([`אולי כ־4${S}מ״מ`, `עד 8${S}מ״מ`]);
  });
  it('9 December: maybe a drizzle', () => {
    expect(lines(day('2026-12-09'))).toEqual(['אולי טפטוף', '']);
  });
  it('10 December: maybe rain, up to 13', () => {
    const r = day('2026-12-10');
    expect(lines(r)).toEqual(['אולי גשם', `עד 13${S}מ״מ`]);
    expect(r.median).toBeCloseTo(0.1);
    expect(r.max).toBeCloseTo(12.6);
  });
  it('nothing reaching 1 mm, or no data at all: nothing', () => {
    expect(dayRain([0, 0.4, 0.9])).toBeNull();
    expect(dayRain([])).toBeNull();
    expect(dayRain(undefined)).toBeNull();
    expect(idx.days.get('2026-12-11')).toBeUndefined();
  });
  it('a null in the middle of a day only drops that forecast', () => {
    const one = rainIndex({ daily: { time: ['2026-12-04'], precipitation_sum_a: [2], precipitation_sum_b: [null], precipitation_sum_c: [6], precipitation_sum_d: [3] } });
    expect(lines(dayRain(one.days.get('2026-12-04')))).toEqual([`כ־3${S}מ״מ`, `בין 2 ל־6${S}מ״מ`]);
  });
});

describe('payload shapes', () => {
  it('no payload or neither block gives no index', () => {
    expect(rainIndex(null)).toBeNull();
    expect(rainIndex({})).toBeNull();
  });
  it('a block without times, or the main forecast (chance only), is no data', () => {
    expect(rainIndex({ hourly: { precipitation_a: [1] } })).toBeNull();
    const main = JSON.parse(fs.readFileSync('dev/fixtures/weather.json', 'utf8')).forecast;
    expect(rainIndex(main)).toBeNull();
  });
});

describe('the rain to come tonight', () => {
  const forecast = { daily: { time: ['2026-12-04'], sunset: ['2026-12-04T16:32'] } };
  it('from sunset: the next hour until 06:00', () => {
    const v = nightRain(idx, forecast, new Date(2026, 11, 4, 19, 40));
    const expected = ['20', '21', '22', '23'].map((h) => `2026-12-04T${h}:00`)
      .concat(['00', '01', '02', '03', '04', '05', '06'].map((h) => `2026-12-05T${h}:00`))
      .reduce((s, k) => { const a = idx.hours.get(k).slice().sort((x, y) => x - y); return s + a[2]; }, 0);
    expect(v).toBeCloseTo(expected);
    expect(mmText(v)).toBe(`כ־${Math.round(expected)}${S}מ״מ`);
  });
  it('by day: none', () => {
    expect(nightRain(idx, forecast, new Date(2026, 11, 4, 10, 12))).toBeNull();
  });
  it('no index: none', () => {
    expect(nightRain(null, forecast, new Date(2026, 11, 4, 19, 40))).toBeNull();
  });
  it('mmText shows from 1 mm', () => {
    expect(mmText(0.9)).toBe('');
    expect(mmText(null)).toBe('');
    expect(mmText(20.7)).toBe(`כ־21${S}מ״מ`);
  });
});
