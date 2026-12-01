import { describe, it, expect } from 'vitest';
import { createTicks } from '../src/ticks.js';

function memStorage(initial = {}) {
  const m = { ...initial };
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, raw: m };
}
const KEY = 'kitchen.ticks.v1';
const at = (s) => new Date(s);

describe('ticks', () => {
  it('toggle and persist', () => {
    const storage = memStorage();
    const now = at('2026-12-02T10:00:00');
    const t = createTicks({ storage, now: () => now, nightEnd: '06:30' });
    expect(t.isTicked('a', 1)).toBe(false);
    t.toggle('a', 1);
    expect(t.isTicked('a', 1)).toBe(true);
    expect(createTicks({ storage, now: () => now, nightEnd: '06:30' }).isTicked('a', 1)).toBe(true);
    t.toggle('a', 1);
    expect(t.isTicked('a', 1)).toBe(false);
    expect(JSON.parse(storage.raw[KEY]).day).toBe('2026-12-02');
  });

  it('reset at 06:30 next morning', () => {
    const storage = memStorage();
    const t = createTicks({ storage, now: () => at('2026-12-02T10:00:00'), nightEnd: '06:30' });
    t.toggle('a', 0);
    t.resetIfNewDay(at('2026-12-03T06:30:00'));
    expect(t.isTicked('a', 0)).toBe(false);
  });

  it('no reset at 06:29', () => {
    const t = createTicks({ storage: memStorage(), now: () => at('2026-12-02T10:00:00'), nightEnd: '06:30' });
    t.toggle('a', 0);
    t.resetIfNewDay(at('2026-12-03T06:29:00'));
    expect(t.isTicked('a', 0)).toBe(true);
  });

  it("clock jump from 1970 does not clear today's ticks", () => {
    const t = createTicks({ storage: memStorage(), now: () => at('2026-12-02T10:00:00'), nightEnd: '06:30' });
    t.toggle('a', 0);
    t.resetIfNewDay(at('1970-01-01T00:00:10'));
    expect(t.isTicked('a', 0)).toBe(true);
    t.resetIfNewDay(at('2026-12-02T10:05:00'));
    expect(t.isTicked('a', 0)).toBe(true);
  });

  it('change of nightEnd setting respected', () => {
    let nightEnd = '06:30';
    const t = createTicks({ storage: memStorage(), now: () => at('2026-12-02T10:00:00'), nightEnd: () => nightEnd });
    t.toggle('a', 0);
    nightEnd = '08:00';
    t.resetIfNewDay(at('2026-12-03T07:00:00'));
    expect(t.isTicked('a', 0)).toBe(true);
    t.resetIfNewDay(at('2026-12-03T08:00:00'));
    expect(t.isTicked('a', 0)).toBe(false);
  });

  it('1970 clock before any day is stored does not clear or lose ticks', () => {
    const storage = memStorage();
    let now = at('1970-01-01T00:00:05');
    const t = createTicks({ storage, now: () => now, nightEnd: '06:30' });
    t.resetIfNewDay(at('1970-01-01T00:00:05'));
    t.toggle('a', 0);
    now = at('2026-12-02T07:00:00');
    t.resetIfNewDay();
    expect(t.isTicked('a', 0)).toBe(true);
    expect(createTicks({ storage, now: () => now, nightEnd: '06:30' }).isTicked('a', 0)).toBe(true);
  });

  it('stored yesterday: 1970 leaves ticks, a real morning clears once, later ticks survive', () => {
    const storage = memStorage({ [KEY]: JSON.stringify({ day: '2026-12-01', ticked: { a: [0, 2] } }) });
    const t = createTicks({ storage, now: () => at('2026-12-02T07:00:00'), nightEnd: '06:30' });
    t.resetIfNewDay(at('1970-01-01T00:00:10'));
    expect(t.isTicked('a', 0)).toBe(true);
    t.resetIfNewDay(at('2026-12-02T06:30:00'));
    expect(t.isTicked('a', 0)).toBe(false);
    expect(t.isTicked('a', 2)).toBe(false);
    t.toggle('a', 1);
    t.resetIfNewDay(at('2026-12-02T09:00:00'));
    expect(t.isTicked('a', 1)).toBe(true);
  });
});
