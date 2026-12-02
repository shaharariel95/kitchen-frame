import { describe, it, expect } from 'vitest';
import { photoCaption } from '../src/photos.js';

const now = new Date(2026, 11, 2, 9, 0);

describe('photoCaption', () => {
  it('dated photo: date, then how long ago', () => {
    const c = photoCaption({ taken: new Date(2026, 9, 1).getTime() }, now);
    expect(c.main).toContain('2026');
    expect(c.sub).toBe('לפני חודשיים');
  });

  it('on this day in an earlier year leads with the years', () => {
    expect(photoCaption({ taken: new Date(2025, 11, 2, 18).getTime() }, now).main).toBe('היום לפני שנה');
    expect(photoCaption({ taken: new Date(2024, 11, 2).getTime() }, now).main).toBe('היום לפני שנתיים');
    const c = photoCaption({ taken: new Date(2021, 11, 2).getTime() }, now);
    expect(c.main).toBe('היום לפני 5 שנים');
    expect(c.sub).toContain('2021');
  });

  it('undated photo falls back to when it was added', () => {
    expect(photoCaption({ taken: 0, mtime: now.getTime() - 3 * 86400000 }, now)).toEqual({ main: 'נוספה לפני 3 ימים', sub: '' });
    expect(photoCaption({ taken: 0, mtime: now.getTime() - 3600000 }, now).main).toBe('נוספה היום');
  });

  it('1970 clock: only the date, never an age', () => {
    const old = new Date(1970, 0, 1);
    expect(photoCaption({ taken: 0, mtime: 5 }, old)).toEqual({ main: '', sub: '' });
    expect(photoCaption({ taken: new Date(2025, 0, 1).getTime() }, old).sub).toBe('');
  });
});
