// The photo deck: a shuffled, wrapping list of the kiosk's photos.

import { relAge, isClockValid, yearsAgo, ageText } from './time.js';
import { BIRTHDAY } from './config.js';

export const BIRTH = new Date(BIRTHDAY[0], BIRTHDAY[1] - 1, BIRTHDAY[2]);

export const photoUrl = (id) => '/api/photo/' + id;

const DATE_FORMAT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

// The polaroid caption: { main, sub }. A dated photo shows its date and how long ago; one taken on
// this day in an earlier year leads with "היום לפני שנה"; an undated one says when it was added.
export function photoCaption(item, now, birth = BIRTH) {
  const valid = isClockValid(now);
  if (item && item.taken > 0) {
    const taken = new Date(item.taken);
    const date = DATE_FORMAT.format(taken);
    // Photos from her birthday on carry her age on the second line.
    const age = ageText(birth, taken);
    if (!valid) return { main: date, sub: age };
    if (onThisDay(item.taken, now)) return { main: `היום ${yearsAgo(now.getFullYear() - taken.getFullYear())}`, sub: age || date };
    return { main: date, sub: age || relAge(item.taken, now) };
  }
  if (item && item.mtime > 0 && valid && isClockValid(new Date(item.mtime))) return { main: `נוספה ${relAge(item.mtime, now)}`, sub: '' };
  return { main: '', sub: '' };
}

// The day screensaver's layout for a photo shown at w×h: 'land' (the photo wide, one column on the
// right) from 1.1 wide per 1 high, else 'cols' (three columns). An unknown size keeps three columns.
export function saverLayout(w, h) {
  if (!(w > 0) || !(h > 0)) {
    return 'cols';
  }
  return w / h >= 1.1 ? 'land' : 'cols';
}

function shuffle(items, random) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const onThisDay = (taken, now) => {
  if (!(taken > 0)) return false;
  const d = new Date(taken);
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() < now.getFullYear();
};

// "Then and now": the photo taken closest to a year before `now` (within 30 days of that date) and
// one of the five newest photos, at least half a year newer. items: [{ id, taken, mtime }].
// Returns { then, now } or null when there is no such pair.
const DAY = 86400000;
export function thenAndNow(items, now, random = Math.random) {
  const target = new Date(now.getTime());
  target.setFullYear(now.getFullYear() - 1);
  let then = null;
  let best = Infinity;
  for (const p of items) {
    if (!(p.taken > 0)) continue;
    const d = Math.abs(p.taken - target);
    if (d <= 30 * DAY && d < best) { best = d; then = p; }
  }
  if (!then) return null;
  const when = (p) => p.taken || p.mtime || 0;
  const newest = items.filter((p) => p.id !== then.id && when(p) - then.taken >= 180 * DAY && when(p) <= now.getTime())
    .sort((a, b) => when(b) - when(a)).slice(0, 5);
  if (!newest.length) return null;
  return { then, now: newest[Math.floor(random() * newest.length)] };
}

// Favourite photo ids, kept in localStorage.
const FAV_KEY = 'kitchen.favs.v1';
function loadFavs() {
  try {
    const a = JSON.parse(localStorage.getItem(FAV_KEY));
    return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string' || typeof x === 'number') : []);
  } catch (e) { return new Set(); }
}
function saveFavs(favs) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...favs])); } catch (e) { /* kept for this session only */ }
}

// order(): 'shuffle' (default) or 'date' (newest first). In shuffle, photos taken on this day in
// earlier years come first when the deck is first filled. In shuffle, favourites also come round
// between the others, about 3 times as often in all, never the same photo twice in a row.
export function createPhotoDeck({ fetch = window.fetch.bind(window), random = Math.random, order: orderMode = () => 'shuffle', now = () => new Date() } = {}) {
  let order = []; // photo ids, in play order
  const info = new Map(); // id -> { mtime, taken }
  let index = 0;
  let why = null;
  const favs = loadFavs();
  let extra = null; // a favourite shown between the others (not its place in `order`)

  const item = (i) => (order.length ? { id: order[i], ...info.get(order[i]) } : null);
  const shown = () => (extra !== null && info.has(extra) ? { id: extra, ...info.get(extra) } : item(index));

  // Throws when the scan cannot be fetched: the caller keeps the deck it has and retries later.
  async function refresh() {
    const res = await fetch('/api/photos');
    if (!res.ok) throw new Error('photos: HTTP ' + res.status);
    const body = await res.json();
    if (!body || !Array.isArray(body.photos)) throw new Error('photos: bad response');
    const listed = new Map(body.photos.map((p) => [p.id, { mtime: p.mtime, taken: p.taken || 0 }]));
    const currentId = order[index];
    // Forget favourites whose photo is gone (not when the scan is empty: storage may be missing).
    if (body.photos.length) {
      let changed = false;
      for (const id of [...favs]) if (!listed.has(id)) { favs.delete(id); changed = true; }
      if (changed) saveFavs(favs);
    }
    const kept = order.filter((id) => listed.has(id));
    const added = shuffle([...listed.keys()].filter((id) => !order.includes(id)), random);
    const wasEmpty = order.length === 0;
    order = kept.concat(added);
    const when = (id) => listed.get(id).taken || listed.get(id).mtime || 0;
    if (orderMode() === 'date') {
      order.sort((a, b) => when(b) - when(a));
    } else if (wasEmpty) {
      const t = now();
      order = order.filter((id) => onThisDay(listed.get(id).taken, t)).concat(order.filter((id) => !onThisDay(listed.get(id).taken, t)));
    }
    info.clear();
    for (const [id, v] of listed) info.set(id, v);
    const at = order.indexOf(currentId);
    index = at >= 0 ? at : 0;
    why = order.length ? null : (typeof body.reason === 'string' ? body.reason : 'empty');
  }

  function next() {
    if (!order.length) return null;
    const was = shown().id;
    const n = order.length;
    const f = order.filter((id) => favs.has(id) && id !== was);
    const nf = order.filter((id) => favs.has(id)).length;
    // Each extra favourite is drawn with chance 2F/(N+2F): per round of N photos that adds 2F
    // favourite showings, so each favourite comes round 3 times.
    if (orderMode() !== 'date' && n > 1 && nf > 0 && nf < n && f.length && random() < (2 * nf) / (n + 2 * nf)) {
      extra = f[Math.floor(random() * f.length)];
      return shown();
    }
    extra = null;
    index = (index + 1) % n;
    if (order[index] === was && n > 1) index = (index + 1) % n;
    return item(index);
  }

  return {
    refresh,
    current: shown,
    peek: () => (order.length ? item((index + 1) % order.length) : null),
    size: () => order.length,
    next,
    prev() {
      if (extra !== null) { extra = null; return item(index); }
      if (order.length) index = (index - 1 + order.length) % order.length;
      return item(index);
    },
    isFav: (id) => favs.has(id),
    toggleFav(id) {
      if (favs.has(id)) favs.delete(id); else favs.add(id);
      saveFavs(favs);
      return favs.has(id);
    },
    reason: () => why,
    all: () => [...info].map(([id, v]) => ({ id, ...v })),
  };
}
