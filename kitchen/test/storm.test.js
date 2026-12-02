import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { stormAlert, hoursFrom } from '../src/weather.js';

const fixture = JSON.parse(fs.readFileSync('dev/fixtures/weather.json', 'utf8'));
const at = (h, m = 0) => new Date(2026, 11, 2, h, m);
function calm() {
  const f = JSON.parse(JSON.stringify(fixture.forecast));
  f.hourly.weather_code = f.hourly.weather_code.map(() => 3);
  f.hourly.wind_gusts_10m = f.hourly.time.map(() => 20);
  return f;
}
const i = (f, hh, day = '02') => f.hourly.time.indexOf(`2026-12-${day}T${hh}:00`);

describe('stormAlert', () => {
  it('calm day: null', () => {
    expect(stormAlert(calm(), at(10, 12))).toBeNull();
  });

  it('thunder only', () => {
    const f = calm();
    f.hourly.weather_code[i(f, '13')] = 95;
    f.hourly.weather_code[i(f, '14')] = 96;
    expect(stormAlert(f, at(10, 12))).toEqual({ start: at(13), thunder: true, gust: null });
  });

  it('gusts only, strongest gust rounded', () => {
    const f = calm();
    f.hourly.wind_gusts_10m[i(f, '15')] = 52.4;
    f.hourly.wind_gusts_10m[i(f, '17')] = 64.6;
    f.hourly.wind_gusts_10m[i(f, '16')] = 49.9;
    expect(stormAlert(f, at(10, 12))).toEqual({ start: at(15), thunder: false, gust: 65 });
  });

  it('both: starts at the first of either', () => {
    const f = calm();
    f.hourly.wind_gusts_10m[i(f, '12')] = 55;
    f.hourly.weather_code[i(f, '13')] = 95;
    f.hourly.wind_gusts_10m[i(f, '13')] = 70;
    expect(stormAlert(f, at(10, 12))).toEqual({ start: at(12), thunder: true, gust: 70 });
  });

  it('a storm earlier today that has passed, or one tomorrow, does not count', () => {
    const f = calm();
    f.hourly.weather_code[i(f, '08')] = 95;
    f.hourly.wind_gusts_10m[i(f, '09')] = 80;
    f.hourly.weather_code[i(f, '02', '03')] = 95;
    expect(stormAlert(f, at(10, 12))).toBeNull();
    expect(stormAlert(f, at(9, 30))).toEqual({ start: at(9), thunder: false, gust: 80 });
  });

  it('old cached payload without gusts: thunder still counts, no crash', () => {
    const f = calm();
    delete f.hourly.wind_gusts_10m;
    expect(stormAlert(f, at(10, 12))).toBeNull();
    f.hourly.weather_code[i(f, '20')] = 95;
    expect(stormAlert(f, at(10, 12))).toEqual({ start: at(20), thunder: true, gust: null });
    expect(hoursFrom(f, at(10, 12), 24).filter((h) => h.storm).map((h) => h.label)).toEqual(['20']);
  });

  it('marks storm hours in the hourly row', () => {
    const f = calm();
    f.hourly.wind_gusts_10m[i(f, '23')] = 50;
    f.hourly.weather_code[i(f, '01', '03')] = 99;
    expect(hoursFrom(f, at(22, 5), 8).filter((h) => h.storm).map((h) => h.label)).toEqual(['23', '01']);
  });
});
