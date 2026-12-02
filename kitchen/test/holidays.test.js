import { describe, it, expect } from 'vitest';
import { holidayNote, hebrewDay } from '../src/holidays.js';

const at = (y, m, d, h = 9, min = 0) => new Date(y, m - 1, d, h, min);

describe('holidayNote', () => {
  it('Hanukkah 5787 (today is 22 Kislev, 2 Dec 2026)', () => {
    expect(hebrewDay(at(2026, 12, 2))).toEqual({ month: 'Kislev', day: 22 });
    expect(holidayNote(at(2026, 12, 2))).toBe('עוד 3 ימים לחנוכה');
    expect(holidayNote(at(2026, 12, 3))).toBe('עוד יומיים לחנוכה');
    expect(holidayNote(at(2026, 12, 4, 10))).toBe('הערב הנר הראשון של חנוכה');
    expect(holidayNote(at(2026, 12, 4, 17, 30), at(2026, 12, 4, 16, 32))).toBe('הנר הראשון של חנוכה');
    expect(holidayNote(at(2026, 12, 5, 10))).toBe('הנר הראשון של חנוכה');
    // the 4th candle is lit on the evening of 7 Dec
    expect(holidayNote(at(2026, 12, 7, 16, 0), at(2026, 12, 7, 16, 32))).toBe('הנר השלישי של חנוכה');
    expect(holidayNote(at(2026, 12, 7, 16, 40), at(2026, 12, 7, 16, 32))).toBe('הנר הרביעי של חנוכה');
    // no sunset data: the day turns at 17:00
    expect(holidayNote(at(2026, 12, 7, 16, 59))).toBe('הנר השלישי של חנוכה');
    expect(holidayNote(at(2026, 12, 7, 17, 0))).toBe('הנר הרביעי של חנוכה');
    // the 8th candle on the evening of 11 Dec (Kislev has 30 days this year), gone the next evening
    expect(holidayNote(at(2026, 12, 11, 18))).toBe('הנר השמיני של חנוכה');
    expect(holidayNote(at(2026, 12, 12, 12))).toBe('הנר השמיני של חנוכה');
    expect(holidayNote(at(2026, 12, 12, 18))).toBe('');
  });

  it('a short Kislev (29 days, 5790): the 8th candle still lands right', () => {
    expect(hebrewDay(at(2029, 12, 7))).toEqual({ month: 'Tevet', day: 1 });
    expect(holidayNote(at(2029, 12, 8, 18))).toBe('הנר השמיני של חנוכה');
    expect(holidayNote(at(2029, 12, 9, 18))).toBe('');
  });

  it('across the Hebrew year boundary: Elul to Rosh Hashana and Yom Kippur', () => {
    expect(holidayNote(at(2027, 9, 25))).toBe('עוד 7 ימים לראש השנה');
    expect(holidayNote(at(2027, 9, 24))).toBe('');
    expect(holidayNote(at(2027, 10, 1))).toBe('מחר ראש השנה');
    expect(holidayNote(at(2027, 10, 2))).toBe('היום ראש השנה');
    expect(holidayNote(at(2027, 10, 4))).toBe('עוד 7 ימים ליום כיפור');
    expect(holidayNote(at(2027, 10, 11))).toBe('היום יום כיפור');
    expect(holidayNote(at(2027, 10, 12))).toBe('עוד 4 ימים לסוכות');
  });

  it('Purim in a plain year and a leap year, and the rest', () => {
    expect(holidayNote(at(2026, 3, 3))).toBe('היום פורים');
    expect(holidayNote(at(2027, 3, 20))).toBe('עוד 3 ימים לפורים'); // Adar II
    expect(holidayNote(at(2027, 2, 20))).toBe(''); // 14 Adar I is not Purim
    expect(holidayNote(at(2027, 1, 22))).toBe('מחר ט״ו בשבט');
    expect(holidayNote(at(2027, 4, 17))).toBe('עוד 5 ימים לפסח');
    expect(holidayNote(at(2027, 6, 11))).toBe('היום שבועות');
  });
});
