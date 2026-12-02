import { it, expect } from 'vitest';
import { daysFrom } from '../src/weather.js';

it('daysFrom labels today/tomorrow, skips past days, tolerates missing fields', () => {
  const f = { daily: { time: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
    temperature_2m_max: [10, 18.4, 17, 16], temperature_2m_min: [5, 11, 10, 9], weather_code: [0, 61, 3], precipitation_probability_max: [0, 90, 20, 5] } };
  const days = daysFrom(f, new Date(2026, 11, 2, 8, 0));
  expect(days.map((d) => d.label).slice(0, 2)).toEqual(['היום', 'מחר']);
  expect(days.length).toBe(3);
  expect(days[0]).toMatchObject({ code: 61, max: 18.4, min: 11, pop: 90 });
  expect(days[2].code).toBe(null);
  expect(daysFrom({}, new Date())).toEqual([]);
});

import { dayHint, hoursFrom } from '../src/weather.js';

it('dayHint: cold, hot, strong sun, or nothing', () => {
  const f = (min, max, uv) => ({ daily: { time: ['2026-12-02'], temperature_2m_min: [min], temperature_2m_max: [max], uv_index_max: [uv] } });
  const d = new Date(2026, 11, 2, 9);
  expect(dayHint(f(8, 15, 2), d)).toContain('קר');
  expect(dayHint(f(20, 33, 9), d)).toContain('חם');
  expect(dayHint(f(18, 26, 7), d)).toContain('קרם הגנה');
  expect(dayHint(f(16, 24, 3), d)).toBe(null);
});

it('the now magnet uses current conditions from this hour', () => {
  const f = { hourly: { time: ['2026-12-02T09:00', '2026-12-02T10:00'], temperature_2m: [10, 11], weather_code: [0, 0], is_day: [1, 1], precipitation_probability: [0, 0] },
    current: { time: '2026-12-02T09:30', temperature_2m: 12.6, weather_code: 61, is_day: 1 } };
  const h = hoursFrom(f, new Date(2026, 11, 2, 9, 40));
  expect(h[0]).toMatchObject({ temp: 13, code: 61 });
});
