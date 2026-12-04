import { describe, it, expect } from 'vitest';
import { photoCaption } from '../src/photos.js';
import { ageText, birthdayToday } from '../src/time.js';

const now = new Date(2026, 11, 2, 9, 0);
const born = new Date(2025, 7, 25);

describe('photoCaption', () => {
  it('dated photo from before the birthday: date, then how long ago', () => {
    const c = photoCaption({ taken: new Date(2025, 6, 1).getTime() }, now, born);
    expect(c.main).toContain('2025');
    expect(c.sub).toBe('לפני שנה');
  });

  it('dated photo from the birthday on: date, then her age', () => {
    const c = photoCaption({ taken: new Date(2026, 0, 20).getTime() }, now, born);
    expect(c.main).toContain('2026');
    expect(c.sub).toBe('בגיל 4 חודשים');
    // the age does not depend on the clock
    expect(photoCaption({ taken: new Date(2026, 0, 20).getTime() }, new Date(1970, 0, 1), born).sub).toBe('בגיל 4 חודשים');
  });

  it('on this day in an earlier year leads with the years', () => {
    expect(photoCaption({ taken: new Date(2025, 11, 2, 18).getTime() }, now, born).main).toBe('היום לפני שנה');
    expect(photoCaption({ taken: new Date(2024, 11, 2).getTime() }, now, born).main).toBe('היום לפני שנתיים');
    const c = photoCaption({ taken: new Date(2021, 11, 2).getTime() }, now, born);
    expect(c.main).toBe('היום לפני 5 שנים');
    expect(c.sub).toContain('2021');
    // on this day after the birthday: the lead stays, the age is the second line
    const n = new Date(2027, 2, 14, 9);
    expect(photoCaption({ taken: new Date(2026, 2, 14).getTime() }, n, born)).toEqual({ main: 'היום לפני שנה', sub: 'בגיל 6 חודשים' });
  });

  it('undated photo falls back to when it was added', () => {
    expect(photoCaption({ taken: 0, mtime: now.getTime() - 3 * 86400000 }, now)).toEqual({ main: 'נוספה לפני 3 ימים', sub: '' });
    expect(photoCaption({ taken: 0, mtime: now.getTime() - 3600000 }, now).main).toBe('נוספה היום');
  });

  it('1970 clock: only the date, never a how-long-ago', () => {
    const old = new Date(1970, 0, 1);
    expect(photoCaption({ taken: 0, mtime: 5 }, old)).toEqual({ main: '', sub: '' });
    expect(photoCaption({ taken: new Date(2025, 0, 1).getTime() }, old, born).sub).toBe('');
  });
});

describe('ageText', () => {
  const birth = new Date(2025, 3, 14);
  const at = (y, m, d) => new Date(y, m - 1, d, 15);
  it.each([
    [at(2025, 4, 13), ''],
    [at(2025, 4, 14), 'ביום הלידה'],
    [at(2025, 4, 15), 'בגיל יום'],
    [at(2025, 4, 16), 'בגיל יומיים'],
    [at(2025, 4, 19), 'בגיל 5 ימים'],
    [at(2025, 4, 21), 'בגיל שבוע'],
    [at(2025, 4, 28), 'בגיל שבועיים'],
    [at(2025, 5, 13), 'בגיל 4 שבועות'],
    [at(2025, 5, 14), 'בגיל חודש'],
    [at(2025, 6, 14), 'בגיל חודשיים'],
    [at(2025, 8, 13), 'בגיל 3 חודשים'],
    [at(2025, 8, 14), 'בגיל 4 חודשים'],
    [at(2026, 4, 14), 'בגיל שנה'],
    [at(2026, 5, 20), 'בגיל שנה וחודש'],
    [at(2026, 6, 14), 'בגיל שנה וחודשיים'],
    [at(2026, 10, 1), 'בגיל שנה ו־5 חודשים'],
    [at(2027, 4, 14), 'בגיל שנתיים'],
    [at(2028, 5, 14), 'בגיל 3 שנים וחודש'],
  ])('%s → %s', (d, text) => { expect(ageText(birth, d)).toBe(text); });

  it('month ends: born on the 31st, the last day of a short month completes the month', () => {
    const b = new Date(2025, 0, 31);
    expect(ageText(b, at(2025, 2, 28))).toBe('בגיל חודש');
    expect(ageText(b, at(2025, 2, 27))).toBe('בגיל 3 שבועות');
    expect(ageText(b, at(2025, 4, 30))).toBe('בגיל 3 חודשים');
    expect(ageText(b, at(2025, 5, 31))).toBe('בגיל 4 חודשים');
    expect(ageText(new Date(2024, 0, 31), at(2024, 2, 29))).toBe('בגיל חודש'); // leap year
  });

  it('birthdayToday: how old she turns today, else 0', () => {
    expect(birthdayToday(birth, new Date(2026, 3, 14, 7))).toBe(1);
    expect(birthdayToday(birth, new Date(2027, 3, 14, 7))).toBe(2);
    expect(birthdayToday(birth, new Date(2026, 3, 15, 7))).toBe(0);
    expect(birthdayToday(birth, new Date(2025, 3, 14, 7))).toBe(0); // the day she was born
  });
});
