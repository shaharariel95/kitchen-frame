import { describe, it, expect } from 'vitest';
import { thenAndNow } from '../src/photos.js';

const now = new Date(2026, 11, 2, 11);
const t = (y, m, d) => new Date(y, m - 1, d, 12).getTime();

describe('thenAndNow', () => {
  it('picks the photo closest to a year ago and one of the five newest', () => {
    const items = [
      { id: 'a', taken: t(2025, 11, 10) }, // 22 days from 2 Dec 2025
      { id: 'b', taken: t(2025, 12, 5) }, // 3 days: closest
      { id: 'c', taken: t(2025, 12, 31) },
      ...['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map((id, i) => ({ id, taken: t(2026, 11, 20 + i) })),
    ];
    const seen = new Set();
    for (const r of [0, 0.3, 0.5, 0.99]) {
      const p = thenAndNow(items, now, () => r);
      expect(p.then.id).toBe('b');
      seen.add(p.now.id);
    }
    expect([...seen].every((id) => ['n2', 'n3', 'n4', 'n5', 'n6'].includes(id))).toBe(true);
    expect(thenAndNow(items, now, () => 0).now.id).toBe('n6'); // newest first
  });

  it('nothing within 30 days of a year ago: no pair', () => {
    const items = [{ id: 'a', taken: t(2025, 10, 30) }, { id: 'n', taken: t(2026, 11, 30) }];
    expect(thenAndNow(items, now)).toBeNull();
    expect(thenAndNow([{ id: 'a', taken: t(2025, 12, 31) }, { id: 'n', taken: t(2026, 11, 30) }], now).then.id).toBe('a');
  });

  it('needs a newer photo (by taken, or by when it was added) at least half a year later', () => {
    expect(thenAndNow([{ id: 'a', taken: t(2025, 12, 2) }, { id: 'b', taken: t(2026, 3, 1) }], now)).toBeNull();
    expect(thenAndNow([{ id: 'a', taken: t(2025, 12, 2) }, { id: 'b', taken: 0, mtime: t(2026, 11, 1) }], now).now.id).toBe('b');
    expect(thenAndNow([{ id: 'a', taken: t(2025, 12, 2) }], now)).toBeNull();
  });

  it('undated photos are never the old one', () => {
    expect(thenAndNow([{ id: 'a', taken: 0, mtime: t(2025, 12, 2) }, { id: 'n', taken: t(2026, 11, 30) }], now)).toBeNull();
  });
});
