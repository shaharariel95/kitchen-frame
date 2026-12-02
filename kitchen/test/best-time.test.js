import { describe, it, expect } from 'vitest';
import { bestTimeOut } from '../src/weather.js';

// One day of hourly data for 2 Dec 2026; every hour dry and 20° unless a test changes it.
function day() {
  const time = Array.from({ length: 24 }, (_, i) => `2026-12-02T${String(i).padStart(2, '0')}:00`);
  return {
    hourly: {
      time,
      temperature_2m: time.map(() => 20),
      precipitation_probability: time.map(() => 0),
      weather_code: time.map(() => 1),
      is_day: time.map(() => 1),
      uv_index: time.map(() => 2),
    },
  };
}
const at = (h, m = 0) => new Date(2026, 11, 2, h, m);
const hours = (r) => r && [r.start.getHours(), r.end.getHours()];

describe('bestTimeOut', () => {
  it('a whole dry day runs from the current hour to 20:00', () => {
    expect(hours(bestTimeOut(day(), at(9, 40)))).toEqual([9, 20]);
  });

  it('rain in the middle: the longer side wins, the earlier one on a tie', () => {
    const f = day();
    f.hourly.precipitation_probability[13] = 60;
    expect(hours(bestTimeOut(f, at(8)))).toEqual([14, 20]); // 6 hours after beats 5 before
    expect(hours(bestTimeOut(f, at(7)))).toEqual([7, 13]); // 6 and 6: the earlier one
  });

  it('a rain code or 30% chance breaks the stretch', () => {
    const f = day();
    f.hourly.weather_code[15] = 61;
    f.hourly.precipitation_probability[12] = 30;
    expect(hours(bestTimeOut(f, at(10)))).toEqual([16, 20]);
  });

  it('cold, hot and strong midday sun are not comfortable', () => {
    const f = day();
    for (let i = 0; i < 24; i++) f.hourly.temperature_2m[i] = i < 10 ? 12 : 22;
    f.hourly.temperature_2m[17] = 31;
    f.hourly.uv_index[12] = 6; // inside 11–15
    f.hourly.uv_index[16] = 8; // outside it: fine
    expect(hours(bestTimeOut(f, at(7)))).toEqual([13, 17]);
  });

  it('needs at least two hours', () => {
    const f = day();
    f.hourly.precipitation_probability = f.hourly.precipitation_probability.map((_, i) => (i === 10 ? 0 : 80));
    expect(bestTimeOut(f, at(9))).toBeNull();
  });

  it('in the evening there is no time left', () => {
    expect(bestTimeOut(day(), at(19, 10))).toBeNull();
    expect(bestTimeOut(day(), at(21))).toBeNull();
    expect(hours(bestTimeOut(day(), at(18, 30)))).toEqual([18, 20]);
  });

  it('the 1970 clock and missing data give null', () => {
    expect(bestTimeOut(day(), new Date(0))).toBeNull();
    expect(bestTimeOut({}, at(10))).toBeNull();
  });

  it('without hourly UV only rain and temperature count', () => {
    const f = day();
    delete f.hourly.uv_index;
    expect(hours(bestTimeOut(f, at(10)))).toEqual([10, 20]);
  });
});
