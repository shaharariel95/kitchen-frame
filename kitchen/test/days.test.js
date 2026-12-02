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
