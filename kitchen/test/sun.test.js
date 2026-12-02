import { describe, it, expect } from 'vitest';
import { sunEvents } from '../src/weather.js';

const hoursAt = (start, n) => Array.from({ length: n }, (_, i) => ({ time: new Date(start.getTime() + i * 3600000) }));
const forecast = {
  daily: {
    sunrise: ['2026-12-02T06:24', '2026-12-03T06:25'],
    sunset: ['2026-12-02T16:32', '2026-12-03T16:32'],
  },
};

describe('sunEvents', () => {
  it('places sunset after its hour and the next sunrise in the morning', () => {
    const now = new Date(2026, 11, 2, 14, 10);
    const ev = sunEvents(forecast, now, hoursAt(new Date(2026, 11, 2, 14), 24));
    expect(ev.map((e) => [e.type, e.label, e.after])).toEqual([['sunset', '16:32', 2], ['sunrise', '06:25', 16]]);
  });

  it('keeps an event later in the current hour and drops one already gone', () => {
    const hours = hoursAt(new Date(2026, 11, 2, 16), 3);
    expect(sunEvents(forecast, new Date(2026, 11, 2, 16, 5), hours).map((e) => e.after)).toEqual([0]);
    expect(sunEvents(forecast, new Date(2026, 11, 2, 16, 40), hours)).toEqual([]);
  });

  it('ignores events outside the row and missing data', () => {
    expect(sunEvents(forecast, new Date(2026, 11, 2, 8), hoursAt(new Date(2026, 11, 2, 8), 4))).toEqual([]);
    expect(sunEvents({}, new Date(2026, 11, 2, 8), hoursAt(new Date(2026, 11, 2, 8), 4))).toEqual([]);
    expect(sunEvents({ daily: { sunset: [null, 'x'] } }, new Date(2026, 11, 2, 8), hoursAt(new Date(2026, 11, 2, 8), 24))).toEqual([]);
  });
});
