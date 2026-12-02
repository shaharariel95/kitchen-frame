// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createPhotoDeck } from '../src/photos.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const fetchOf = (list) => async () => ({ ok: true, json: async () => ({ photos: list.map((id) => ({ id, mtime: 1, taken: 0 })) }) });

// Small seeded generator so the counts are repeatable.
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

beforeEach(() => { localStorage.clear(); });

describe('favourite photos', () => {
  it('come round about 3 times as often, never twice in a row', async () => {
    localStorage.setItem('kitchen.favs.v1', JSON.stringify(['p1', 'p7']));
    const deck = createPhotoDeck({ fetch: fetchOf(ids(12)), random: seeded(7) });
    await deck.refresh();
    const count = {};
    let prev = deck.current().id;
    for (let i = 0; i < 24000; i++) {
      const id = deck.next().id;
      expect(id).not.toBe(prev);
      count[id] = (count[id] || 0) + 1;
      prev = id;
    }
    const others = ids(12).filter((id) => id !== 'p1' && id !== 'p7');
    const plain = others.reduce((a, id) => a + count[id], 0) / others.length;
    for (const f of ['p1', 'p7']) expect(count[f] / plain).toBeGreaterThan(2.6);
    for (const f of ['p1', 'p7']) expect(count[f] / plain).toBeLessThan(3.4);
    for (const id of others) expect(count[id] / plain).toBeGreaterThan(0.9);
  });

  it('no favourites, or date order: a plain round', async () => {
    const deck = createPhotoDeck({ fetch: fetchOf(ids(5)), random: seeded(3) });
    await deck.refresh();
    const seen = Array.from({ length: 5 }, () => deck.next().id);
    expect(new Set(seen).size).toBe(5);
    localStorage.setItem('kitchen.favs.v1', JSON.stringify(['p2']));
    const dated = createPhotoDeck({ fetch: fetchOf(ids(5)), random: seeded(3), order: () => 'date' });
    await dated.refresh();
    expect(new Set(Array.from({ length: 5 }, () => dated.next().id)).size).toBe(5);
  });

  it('toggles and remembers, and forgets photos that are gone', async () => {
    const deck = createPhotoDeck({ fetch: fetchOf(ids(3)) });
    await deck.refresh();
    expect(deck.toggleFav('p0')).toBe(true);
    expect(deck.toggleFav('p2')).toBe(true);
    expect(deck.isFav('p0')).toBe(true);
    expect(deck.toggleFav('p0')).toBe(false);
    expect(JSON.parse(localStorage.getItem('kitchen.favs.v1'))).toEqual(['p2']);

    const later = createPhotoDeck({ fetch: fetchOf(['p0', 'p1']) }); // p2 deleted
    await later.refresh();
    expect(later.isFav('p2')).toBe(false);
    expect(JSON.parse(localStorage.getItem('kitchen.favs.v1'))).toEqual([]);

    localStorage.setItem('kitchen.favs.v1', JSON.stringify(['p0']));
    const empty = createPhotoDeck({ fetch: fetchOf([]) }); // storage missing: keep them
    await empty.refresh();
    expect(JSON.parse(localStorage.getItem('kitchen.favs.v1'))).toEqual(['p0']);
  });

  it('prev after an extra favourite goes back to the photo before it', async () => {
    let rolls = [];
    const deck = createPhotoDeck({ fetch: fetchOf(ids(5)), random: () => (rolls.length ? rolls.shift() : 0.5) });
    await deck.refresh();
    const away = [deck.current().id, deck.peek().id];
    const fav = ids(5).find((id) => !away.includes(id));
    deck.toggleFav(fav);
    rolls = [0.99, 0.0, 0.0]; // first next(): no extra; second: an extra, the only favourite
    const a = deck.next().id;
    expect(deck.next().id).toBe(fav);
    expect(deck.current().id).toBe(fav);
    expect(deck.prev().id).toBe(a);
  });
});
