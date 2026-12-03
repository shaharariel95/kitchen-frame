import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { dayHours } from '../src/weather.js';

const fixture = JSON.parse(fs.readFileSync('dev/fixtures/weather.json', 'utf8'));
const copy = () => JSON.parse(JSON.stringify(fixture.forecast));
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);
const labels = (r) => r.slots.map((s) => (s.past ? 'p' : s.missing ? '-' : s.label));

describe('dayHours', () => {
  it('today: earlier hours carry their data and past: true; the current hour is marked now', () => {
    const r = dayHours(copy(), at(2, 10, 20), 0);
    expect(r.slots).toHaveLength(24);
    expect(r.slots.slice(0, 10).every((s) => s.past && typeof s.temp === 'number' && !s.now)).toBe(true);
    expect(r.slots[0]).toMatchObject({ hour: 0, label: '00', temp: 15, past: true });
    expect(r.slots[10]).toMatchObject({ hour: 10, label: '10', temp: 16, now: true });
    expect(r.slots[10].past).toBeUndefined();
    expect(r.slots.filter((s) => s.now)).toHaveLength(1);
    expect(r.slots[23].label).toBe('23');
    expect(r.missing).toBe(0);
  });

  it('today: a past hour missing from the data is a missing slot, not a past one', () => {
    const f = copy();
    f.hourly.temperature_2m[f.hourly.time.indexOf('2026-12-02T03:00')] = null;
    const i = f.hourly.time.indexOf('2026-12-02T05:00');
    for (const k of Object.keys(f.hourly)) f.hourly[k].splice(i, 1);
    const r = dayHours(f, at(2, 10, 20), 0);
    expect(r.slots[3]).toEqual({ hour: 3, missing: true });
    expect(r.slots[5]).toEqual({ hour: 5, missing: true });
    expect(r.missing).toBe(2);
  });

  it('other days have no past or now marks', () => {
    const r = dayHours(copy(), at(2, 10, 20), 1);
    expect(r.slots.some((s) => s.past || s.now)).toBe(false);
  });

  it('a full future day: 24 hours with temperature, rain, day/night and storm', () => {
    const r = dayHours(copy(), at(2, 10), 1); // Dec 3: thunder and 65 km/h gusts at 13–14
    expect(labels(r)).toEqual(Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')));
    expect(r.slots[13]).toMatchObject({ temp: 16, pop: 90, code: 95, storm: true, isDay: true });
    expect(r.slots[12].storm).toBe(false);
    expect(r.slots[2].isDay).toBe(false);
    expect(r.missing).toBe(0);
  });

  it('a partial last day: the missing hours are marked, never made up', () => {
    const f = copy();
    const cut = f.hourly.time.indexOf('2026-12-08T15:00');
    for (const k of ['time', 'temperature_2m', 'precipitation_probability', 'weather_code', 'is_day', 'uv_index', 'wind_gusts_10m']) f.hourly[k] = f.hourly[k].slice(0, cut);
    const r = dayHours(f, at(2, 10), 6);
    expect(r.slots).toHaveLength(24);
    expect(r.slots[14].label).toBe('14');
    expect(r.slots.slice(15).every((s) => s.missing)).toBe(true);
    expect(r.missing).toBe(9);
    expect(dayHours(f, at(2, 10), 7).missing).toBe(24); // past the data
  });

  it('a spring DST day (23 hours): 02:00 is missing, nothing is invented', () => {
    const f = copy();
    const day = f.hourly.time.findIndex((t) => t.startsWith('2026-12-04'));
    const i = f.hourly.time.indexOf('2026-12-04T02:00');
    for (const k of Object.keys(f.hourly)) f.hourly[k].splice(i, 1);
    const r = dayHours(f, at(2, 10), 2);
    expect(r.slots).toHaveLength(24);
    expect(r.slots[2]).toEqual({ hour: 2, missing: true });
    expect(r.slots[3].temp).toBe(Math.round(fixture.forecast.hourly.temperature_2m[day + 3]));
    expect(r.missing).toBe(1);
  });

  it('an autumn DST day (25 hours): the repeated 01:00 shows twice', () => {
    const f = copy();
    const i = f.hourly.time.indexOf('2026-12-04T01:00');
    for (const k of Object.keys(f.hourly)) f.hourly[k].splice(i + 1, 0, f.hourly[k][i]);
    f.hourly.temperature_2m[i + 1] = 30;
    const r = dayHours(f, at(2, 10), 2);
    expect(r.slots).toHaveLength(25);
    expect(labels(r).slice(0, 4)).toEqual(['00', '01', '01', '02']);
    expect(r.slots[2].temp).toBe(30);
    expect(r.missing).toBe(0);
  });

  it('no data, or a 1970 clock: every hour missing or past, no throw', () => {
    expect(dayHours({ hourly: null }, at(2, 10), 1).missing).toBe(24);
    expect(dayHours(copy(), new Date(0), 0).slots.every((s) => s.missing)).toBe(true);
  });
});
