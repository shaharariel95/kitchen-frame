import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { rangeLabel } from '../src/weather.js';

const fixture = JSON.parse(fs.readFileSync('dev/fixtures/weather.json', 'utf8'));
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);
function flat(t) {
  const f = JSON.parse(JSON.stringify(fixture.forecast));
  f.hourly.temperature_2m = f.hourly.temperature_2m.map(() => t);
  return f;
}
const i = (f, s) => f.hourly.time.indexOf(s);

describe('rangeLabel', () => {
  it('by day: today\'s range from the daily block', () => {
    const f = flat(15);
    f.daily.temperature_2m_min[0] = 12.6;
    f.daily.temperature_2m_max[0] = 17.4;
    expect(rangeLabel(f, at(2, 10))).toBe('היום 13°–17°');
    expect(rangeLabel(f, at(2, 16, 59))).toBe('היום 13°–17°');
  });

  it('in the evening: tonight\'s low until 06:00, not tomorrow\'s range', () => {
    const f = flat(15);
    f.hourly.temperature_2m[i(f, '2026-12-03T04:00')] = 10.6;
    f.hourly.temperature_2m[i(f, '2026-12-03T07:00')] = 5; // after 06:00: not tonight
    expect(rangeLabel(f, at(2, 17))).toBe('הלילה עד 11°');
    expect(rangeLabel(f, at(2, 23, 30))).toBe('הלילה עד 11°');
  });

  it('after midnight: the rest of the night', () => {
    const f = flat(15);
    f.hourly.temperature_2m[i(f, '2026-12-03T01:00')] = 9; // already past at 02:30
    f.hourly.temperature_2m[i(f, '2026-12-03T05:00')] = 11;
    expect(rangeLabel(f, at(3, 2, 30))).toBe('הלילה עד 11°');
  });

  it('no data for now (1970 clock, or past the data): empty', () => {
    expect(rangeLabel(flat(15), new Date(0))).toBe('');
    expect(rangeLabel(flat(15), new Date(1970, 0, 1, 20))).toBe('');
    expect(rangeLabel({ hourly: null, daily: null }, at(2, 10))).toBe('');
  });
});
