import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { rainIndex, saverWeather, nightRain } from '../src/weather.js';

const forecast = JSON.parse(fs.readFileSync('dev/fixtures/weather.json', 'utf8')).forecast;
const rain = rainIndex(JSON.parse(fs.readFileSync('dev/fixtures/rain.json', 'utf8')));
const p2 = (n) => String(n).padStart(2, '0');
const key = (d, h) => `2026-12-${p2(d)}T${p2(h)}:00`;
const mid = (k) => { const a = rain.hours.get(k).slice().sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const popAt = (k) => forecast.hourly.precipitation_probability[forecast.hourly.time.indexOf(k)];

describe('the screensaver weather (4 December)', () => {
  it('by day: the highest chance and the rain still to come until the end of today', () => {
    const w = saverWeather(forecast, rain, new Date(2026, 11, 4, 10, 12));
    const hours = Array.from({ length: 14 }, (_, k) => 10 + k);
    expect(w.pop).toBe(Math.max(...hours.map((h) => popAt(key(4, h)))));
    expect(w.mm).toBeCloseTo(hours.slice(1).reduce((s, h) => s + mid(key(4, h)), 0));
    expect(w.next.map((n) => n.label)).toEqual(['11', '12', '13']);
    expect(typeof w.temp).toBe('number');
  });
  it('in the evening: the span runs until 06:00 and counts only what is still to come', () => {
    const at1940 = saverWeather(forecast, rain, new Date(2026, 11, 4, 19, 40));
    const at1840 = saverWeather(forecast, rain, new Date(2026, 11, 4, 18, 40));
    expect(at1940.mm).toBeCloseTo(nightRain(rain, forecast, new Date(2026, 11, 4, 19, 40)));
    expect(at1840.mm - at1940.mm).toBeCloseTo(mid(key(4, 19)));
    const night = [19, 20, 21, 22, 23].map((h) => key(4, h)).concat([0, 1, 2, 3, 4, 5, 6].map((h) => key(5, h)));
    expect(at1940.pop).toBe(Math.max(...night.map(popAt)));
  });
  it('without rain data there is no amount', () => {
    expect(saverWeather(forecast, null, new Date(2026, 11, 4, 10, 12)).mm).toBeNull();
  });
  it('across midnight the next hours are 23:00, 00:00 and 01:00', () => {
    const w = saverWeather(forecast, rain, new Date(2026, 11, 4, 22, 30));
    expect(w.next.map((n) => n.label)).toEqual(['23', '00', '01']);
    expect(w.next.every((n) => !n.missing)).toBe(true);
  });
  it('a storm hour is marked', () => {
    const f = structuredClone(forecast);
    f.hourly.weather_code[f.hourly.time.indexOf(key(4, 12))] = 95;
    expect(saverWeather(f, rain, new Date(2026, 11, 4, 10, 12)).next.map((n) => n.storm)).toEqual([false, true, false]);
  });
});

describe('the screensaver weather, edge cases', () => {
  const small = (pops, temps = pops.map(() => 15)) => ({
    hourly: {
      time: pops.map((_, k) => key(4, 10 + k)),
      temperature_2m: temps,
      precipitation_probability: pops,
      weather_code: pops.map(() => 2),
      is_day: pops.map(() => 1),
    },
    daily: { time: ['2026-12-04'], sunset: ['2026-12-04T16:32'] },
  });
  it('a dry day: a low chance and no amount', () => {
    const dry = { hours: new Map([[key(4, 11), [0, 0, 0, 0, 0]], [key(4, 12), [0, 0.1, 0, 0, 0]]]), days: new Map() };
    const w = saverWeather(small([5, 10, 0, 0]), dry, new Date(2026, 11, 4, 10, 5));
    expect(w.pop).toBe(10);
    expect(w.mm).toBe(0);
  });
  it('a missing hour, or one without a temperature, is missing', () => {
    const f = small([5, 10, 20], [15, null, 16]);
    const w = saverWeather(f, null, new Date(2026, 11, 4, 10, 5));
    expect(w.next).toEqual([
      { label: '11', missing: true },
      { label: '12', code: 2, isDay: true, temp: 16, storm: false },
      { label: '13', missing: true },
    ]);
  });
  it('no current hour: nothing', () => {
    expect(saverWeather(small([5]), null, new Date(2026, 11, 4, 14, 0))).toBeNull();
  });
});
