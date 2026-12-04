// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createPhotoDeck, photoUrl, saverLayout } from '../src/photos.js';
import { startPhotos } from '../src/ui/photo-view.js';

const P = (n) => ({ id: String(n).padStart(16, '0'), mtime: 1796200000000 + n });
const listing = (photos, reason = null) => ({ ok: true, json: async () => ({ photos, scanned: 1, reason }) });
const fetchOf = (...responses) => {
  const f = vi.fn();
  responses.forEach((r) => f.mockResolvedValueOnce(r));
  f.mockResolvedValue(responses[responses.length - 1]);
  return f;
};

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('deck', () => {
  it('shuffles all ids', async () => {
    const photos = [1, 2, 3, 4, 5].map(P);
    const deck = createPhotoDeck({ fetch: fetchOf(listing(photos)), random: () => 0 });
    await deck.refresh();
    const seen = [];
    for (let i = 0; i < 5; i++) { seen.push(deck.current().id); deck.next(); }
    expect(seen.slice().sort()).toEqual(photos.map((p) => p.id));
    expect(seen).not.toEqual(photos.map((p) => p.id)); // random()=0 rotates the order
  });

  it('next/prev wrap', async () => {
    const deck = createPhotoDeck({ fetch: fetchOf(listing([P(1), P(2), P(3)])), random: () => 0.99 });
    await deck.refresh();
    const first = deck.current();
    deck.next(); deck.next();
    expect(deck.next()).toEqual(first);
    expect(deck.prev().id).not.toBe(first.id);
    deck.next();
    expect(deck.current()).toEqual(first);
    expect(deck.prev().id).not.toBe(first.id);
  });

  it('refresh keeps current', async () => {
    const deck = createPhotoDeck({ fetch: fetchOf(listing([P(1), P(2), P(3)]), listing([P(3), P(4), P(2), P(1)])), random: () => 0.5 });
    await deck.refresh();
    deck.next();
    const cur = deck.current();
    await deck.refresh();
    expect(deck.current().id).toBe(cur.id);
    expect(deck.size()).toBe(4);
  });

  it('refresh drops a vanished current photo', async () => {
    const deck = createPhotoDeck({ fetch: fetchOf(listing([P(1), P(2)]), listing([P(2)])), random: () => 0.5 });
    await deck.refresh();
    if (deck.current().id !== P(1).id) deck.next();
    await deck.refresh();
    expect(deck.current().id).toBe(P(2).id);
  });

  it('empty with reason no-permission', async () => {
    const deck = createPhotoDeck({ fetch: fetchOf(listing([], 'no-permission')) });
    await deck.refresh();
    expect(deck.current()).toBeNull();
    expect(deck.next()).toBeNull();
    expect(deck.prev()).toBeNull();
    expect(deck.reason()).toBe('no-permission');
  });

  it('failed refresh throws and keeps the deck', async () => {
    const f = fetchOf(listing([P(1)]), { ok: false, status: 503, json: async () => ({}) });
    const deck = createPhotoDeck({ fetch: f });
    await deck.refresh();
    await expect(deck.refresh()).rejects.toThrow();
    expect(deck.current().id).toBe(P(1).id);
  });

  it('photoUrl', () => { expect(photoUrl('abc')).toBe('/api/photo/abc'); });
});

function fakeDeck(photos) {
  let i = 0;
  const d = {
    refresh: vi.fn(async () => {}),
    current: () => photos[i] || null,
    peek: () => photos[(i + 1) % photos.length] || null,
    size: () => photos.length,
    next: vi.fn(() => { i = (i + 1) % photos.length; return photos[i]; }),
    prev: vi.fn(() => { i = (i - 1 + photos.length) % photos.length; return photos[i]; }),
    reason: () => null,
  };
  return d;
}
function mountPhoto() {
  document.body.innerHTML = '<div id="photo"><div class="pin"></div><div class="frame"></div><div class="caption"></div></div>';
  return document.getElementById('photo');
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const shownImg = (el) => el.querySelector('.frame img:last-of-type');
const loadImg = async (el) => { const img = shownImg(el); img.dispatchEvent(new Event('load')); await flush(); return img; };
const noop = () => () => {};

describe('photos view', () => {
  it('caption says when an undated photo was added (nothing for a 1970 file time)', async () => {
    const el = mountPhoto();
    const ctl = startPhotos(el, { deck: fakeDeck([{ id: 'b'.repeat(16), mtime: Date.now() - 3600000, taken: 0 }]), settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    await loadImg(el);
    expect(el.querySelector('.caption').textContent).toBe('נוספה היום');
    ctl.stop();
    const el2 = mountPhoto();
    const ctl2 = startPhotos(el2, { deck: fakeDeck([{ id: 'b'.repeat(16), mtime: 5, taken: 0 }]), settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    await loadImg(el2);
    expect(el2.querySelector('.caption').textContent).toBe('');
    ctl2.stop();
  });

  it('shows the first photo with the date it was taken', async () => {
    const el = mountPhoto();
    const deck = fakeDeck([{ id: 'a'.repeat(16), mtime: 5, taken: new Date(2026, 11, 2, 12).getTime() }]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    const img = await loadImg(el);
    expect(img.getAttribute('src')).toBe('/api/photo/' + 'a'.repeat(16));
    expect(el.querySelector('.caption').firstChild.textContent).toBe('2 בדצמבר 2026');
    ctl.stop();
  });

  it('the age keeps its number with its unit (a non-breaking space)', async () => {
    const el = mountPhoto();
    const deck = fakeDeck([{ id: 'a'.repeat(16), mtime: 5, taken: new Date(2026, 8, 1, 12).getTime() }]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    await loadImg(el);
    expect(el.querySelector('.caption .ago').textContent).toBe('בגיל 11 חודשים');
    ctl.stop();
  });

  it('tells the screensaver layout of each photo from the size it is shown at', async () => {
    const el = mountPhoto();
    const onLayout = vi.fn();
    const deck = fakeDeck([P(1), P(2)]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop, onLayout });
    await flush();
    const load = async (w, h) => {
      const img = shownImg(el);
      Object.defineProperty(img, 'naturalWidth', { value: w });
      Object.defineProperty(img, 'naturalHeight', { value: h });
      await loadImg(el);
    };
    await load(1600, 1200);
    ctl.showPair({ then: P(1), now: P(2) });
    ctl.endPair();
    await load(1200, 1600);
    expect(onLayout.mock.calls).toEqual([['land'], ['cols']]);
    ctl.stop();
  });

  it('tells when then-and-now comes up and goes away', async () => {
    const el = mountPhoto();
    const onPair = vi.fn();
    const deck = fakeDeck([P(1), P(2)]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop, onPair });
    await flush();
    ctl.showPair({ then: P(1), now: P(2) });
    ctl.endPair();
    expect(onPair.mock.calls).toEqual([[true], [false]]);
    ctl.stop();
  });

  it('advances every photoMin minutes, rescanning first', async () => {
    vi.useFakeTimers();
    const el = mountPhoto();
    const deck = fakeDeck([P(1), P(2)]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await vi.advanceTimersByTimeAsync(0);
    expect(deck.refresh).toHaveBeenCalledTimes(1);
    expect(deck.next).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * 60000 - 1);
    expect(deck.next).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(deck.refresh).toHaveBeenCalledTimes(2);
    expect(deck.next).toHaveBeenCalledTimes(1);
    ctl.stop();
    await vi.advanceTimersByTimeAsync(10 * 60000);
    expect(deck.next).toHaveBeenCalledTimes(1);
  });

  it('a failed rescan warns, keeps the deck and the chain goes on', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mountPhoto();
    const deck = fakeDeck([P(1), P(2)]);
    deck.refresh.mockRejectedValue(new Error('offline'));
    const ctl = startPhotos(el, { deck, settings: { photoMin: 1 }, onSettings: noop });
    await vi.advanceTimersByTimeAsync(60000);
    await vi.advanceTimersByTimeAsync(60000);
    expect(warn).toHaveBeenCalled();
    expect(deck.next).toHaveBeenCalledTimes(2);
    ctl.stop();
  });

  it('photoMin changes apply from the next scheduling', async () => {
    vi.useFakeTimers();
    const el = mountPhoto();
    const deck = fakeDeck([P(1), P(2)]);
    let push;
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: (fn) => { push = fn; return () => {}; } });
    await vi.advanceTimersByTimeAsync(2 * 60000);
    expect(deck.next).toHaveBeenCalledTimes(1);
    push({ photoMin: 5 });
    await vi.advanceTimersByTimeAsync(2 * 60000); // the old 2-minute timer was already set
    expect(deck.next).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5 * 60000 - 1);
    expect(deck.next).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(deck.next).toHaveBeenCalledTimes(3);
    ctl.stop();
  });

  it('swipe left shows the next photo and restarts the timer', async () => {
    vi.useFakeTimers();
    const el = mountPhoto();
    const deck = fakeDeck([P(1), P(2), P(3)]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await vi.advanceTimersByTimeAsync(90000);
    const fire = (type, x, id = 1) => {
      const e = new Event(type, { bubbles: true });
      Object.assign(e, { clientX: x, clientY: 300, pointerId: id, pointerType: 'touch', button: 0 });
      el.dispatchEvent(e);
    };
    fire('pointerdown', 400); fire('pointerup', 250);
    expect(deck.next).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60000 - 1);
    expect(deck.next).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(deck.next).toHaveBeenCalledTimes(2);
    fire('pointerdown', 250); fire('pointerup', 400);
    expect(deck.prev).toHaveBeenCalledTimes(1);
    ctl.stop();
  });

  it('404 on a photo skips to the next', async () => {
    const el = mountPhoto();
    const deck = fakeDeck([P(1), P(2), P(3)]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    shownImg(el).dispatchEvent(new Event('error'));
    await flush();
    expect(deck.next).toHaveBeenCalledTimes(1);
    expect(shownImg(el).getAttribute('src')).toBe(photoUrlOf(2));
    await loadImg(el);
    expect(el.querySelector('.empty')).toBeNull();
    ctl.stop();
  });

  it('all photos erroring stops after one full cycle and shows the empty state', async () => {
    const el = mountPhoto();
    const deck = fakeDeck([P(1), P(2), P(3)]);
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    for (let i = 0; i < 3; i++) { shownImg(el)?.dispatchEvent(new Event('error')); await flush(); }
    expect(deck.next).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.empty').textContent).toContain('אין עדיין תמונות');
    expect(el.querySelector('.empty').textContent).toContain('Pictures/HomeHQ');
    expect(el.querySelector('.caption').textContent).toBe('');
    ctl.stop();
  });

  it('an empty deck shows the empty polaroid', async () => {
    const el = mountPhoto();
    const deck = { ...fakeDeck([P(1)]), current: () => null, peek: () => null, size: () => 0, reason: () => 'empty' };
    const ctl = startPhotos(el, { deck, settings: { photoMin: 2 }, onSettings: noop });
    await flush();
    expect(el.querySelector('.empty .hint').textContent).toBe('אין עדיין תמונות');
    ctl.stop();
  });
});

const photoUrlOf = (n) => photoUrl(P(n).id);

describe('screensaver layout', () => {
  it('landscape from 1.1 wide per 1 high, three columns otherwise or without a size', () => {
    expect(saverLayout(3000, 4000)).toBe('cols'); // portrait
    expect(saverLayout(4000, 3000)).toBe('land'); // 4:3
    expect(saverLayout(1920, 1080)).toBe('land'); // 16:9
    expect(saverLayout(1000, 1000)).toBe('cols'); // square
    expect(saverLayout(1100, 1000)).toBe('land');
    expect(saverLayout(1099, 1000)).toBe('cols');
    expect(saverLayout(0, 0)).toBe('cols');
    expect(saverLayout(undefined, 800)).toBe('cols');
    expect(saverLayout(1600, 0)).toBe('cols');
  });
});
