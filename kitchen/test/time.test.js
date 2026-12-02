import { describe, it, expect } from 'vitest';
import { isClockValid, isNight, formatClock, formatHebrewDate, serviceDay } from '../src/time.js';

const at = (h, m) => new Date(2026, 11, 2, h, m);

describe('time', () => {
  it('isClockValid: 1970 false, 2026 true', () => {
    expect(isClockValid(new Date(0))).toBe(false);
    expect(isClockValid(new Date(2026, 11, 2))).toBe(true);
  });

  it('isNight: wrapping window 18:30-06:30', () => {
    const n = (h, m) => isNight(at(h, m), '18:30', '06:30');
    expect(n(18, 29)).toBe(false);
    expect(n(18, 30)).toBe(true);
    expect(n(23, 59)).toBe(true);
    expect(n(0, 0)).toBe(true);
    expect(n(6, 29)).toBe(true);
    expect(n(6, 30)).toBe(false);
    expect(n(12, 0)).toBe(false);
  });

  it('isNight: start == end is never night', () => {
    expect(isNight(at(3, 0), '06:00', '06:00')).toBe(false);
    expect(isNight(at(6, 0), '06:00', '06:00')).toBe(false);
  });

  it('isNight: non-wrapping window', () => {
    expect(isNight(at(3, 0), '01:00', '05:00')).toBe(true);
    expect(isNight(at(6, 0), '01:00', '05:00')).toBe(false);
  });

  it('serviceDay: rolls over at nightEnd', () => {
    expect(serviceDay(at(6, 29), '06:30')).toBe('2026-12-01');
    expect(serviceDay(at(6, 30), '06:30')).toBe('2026-12-02');
  });

  it('serviceDay: crosses month and year boundaries', () => {
    expect(serviceDay(new Date(2027, 0, 1, 3, 0), '06:30')).toBe('2026-12-31');
  });

  it('formatClock: 24h zero padded', () => {
    expect(formatClock(new Date(2026, 11, 2, 7, 5))).toBe('07:05');
    expect(formatClock(new Date(2026, 11, 2, 23, 40))).toBe('23:40');
  });

  it('formatHebrewDate: weekday, day, month; no year, no middle dot', () => {
    const s = formatHebrewDate(new Date(2026, 11, 2, 12, 0));
    expect(s).not.toMatch(/2026/);
    expect(s).not.toContain('\u00b7');
    expect(s).toMatch(/\u05e8\u05d1\u05d9\u05e2\u05d9/); // רביעי
    expect(s).toMatch(/2/);
    expect(s).toMatch(/\u05d3\u05e6\u05de\u05d1\u05e8/); // דצמבר
  });
});

import { hebrewNumeral, formatHebrewCalendar } from '../src/time.js';
import { it as it2, expect as expect2 } from 'vitest';
it2('hebrew numerals and calendar date', () => {
  expect2([1, 11, 15, 16, 20, 30].map(hebrewNumeral)).toEqual(['א׳', 'י״א', 'ט״ו', 'ט״ז', 'כ׳', 'ל׳']);
  expect2(formatHebrewCalendar(new Date(2026, 11, 2))).toMatch(/^[א-ת״׳]+ ב?[א-ת]+/);
});
