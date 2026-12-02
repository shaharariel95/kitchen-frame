import { photoUrl } from '../photos.js';
import { onSettingsChange } from '../settings.js';
import { relAge, isClockValid } from '../time.js';
import { attachSwipe } from '../swipe.js';

const EMPTY_RETRY_MS = 15 * 1000;
const CLEANUP_MS = 1000;
const DATE_FORMAT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

const EMPTY_HTML =
  '<div class="empty"><p class="hint">אין עדיין תמונות</p>' +
  '<p class="sub">מוסיפים מהמחשב לתיקייה <bdi dir="ltr">Pictures/HomeHQ</bdi></p></div>';

// Fills the polaroid `el` (.frame + .caption inside) from `deck` and rotates it every photoMin minutes.
// `settings` is the loaded settings object; later changes arrive through `onSettings`.
export function startPhotos(el, { deck, settings, onSettings = onSettingsChange }) {
  const frame = el.querySelector('.frame');
  const caption = el.querySelector('.caption');
  let photoMin = settings.photoMin;
  let timer = null;
  let cleanup = null;
  let stopped = false;
  let epoch = 0; // bumped by a swipe so a rescan already in flight does not advance again
  let token = 0; // identifies the photo currently being shown
  let errors = 0; // consecutive photos that failed to load
  let pinned = false; // a long-press keeps the current photo on screen

  function clearFrame() {
    clearTimeout(cleanup);
    frame.querySelectorAll('img, .empty').forEach((n) => n.remove());
  }

  function showEmpty() {
    token += 1;
    clearFrame();
    frame.insertAdjacentHTML('beforeend', EMPTY_HTML);
    caption.textContent = '';
  }

  function show(item) {
    if (!item) return showEmpty();
    const mine = ++token;
    frame.querySelectorAll('.empty').forEach((n) => n.remove());
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.addEventListener('load', () => {
      if (mine !== token) return;
      errors = 0;
      img.classList.add('in');
      const t = new Date();
      caption.innerHTML = item.taken > 0
        ? `${DATE_FORMAT.format(new Date(item.taken))}${isClockValid(t) ? `<span class="ago">${relAge(item.taken, t)}</span>` : ''}`
        : '';
      clearTimeout(cleanup);
      cleanup = setTimeout(() => {
        frame.querySelectorAll('img').forEach((n) => { if (n !== img && (n.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING)) n.remove(); });
      }, CLEANUP_MS);
      const upcoming = deck.size() > 1 ? deck.peek() : null;
      if (upcoming) new Image().src = photoUrl(upcoming.id); // warm the cache for the next swap
    });
    img.addEventListener('error', () => {
      if (mine !== token) return;
      img.remove();
      errors += 1;
      if (errors >= deck.size()) showEmpty(); // a whole cycle failed: stop skipping
      else show(deck.next());
    });
    frame.appendChild(img);
    img.src = photoUrl(item.id);
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, delay);
  }

  async function tick(first = false) {
    const mine = epoch;
    let delay = photoMin * 60 * 1000;
    try {
      try {
        await deck.refresh();
      } catch (e) {
        console.warn('photos: rescan failed, keeping the current deck', e);
      }
      if (stopped || mine !== epoch) return;
      if (!first && !pinned) { errors = 0; deck.next(); }
      show(deck.current());
      if (deck.size() === 0) delay = Math.min(delay, EMPTY_RETRY_MS);
    } catch (e) {
      console.warn('photos: tick failed', e);
    } finally {
      if (!stopped && mine === epoch) schedule(delay);
    }
  }

  function flip(move) {
    if (stopped || deck.size() === 0) return;
    epoch += 1;
    errors = 0;
    try { show(move()); } catch (e) { console.warn('photos: swipe failed', e); }
    schedule(photoMin * 60 * 1000);
  }

  const detach = attachSwipe(el, { onLeft: () => flip(() => deck.next()), onRight: () => flip(() => deck.prev()) });
  const unsubscribe = onSettings((s) => { photoMin = s.photoMin; });

  tick(true);
  return {
    togglePin() {
      pinned = !pinned;
      el.classList.toggle('pinned', pinned);
      return pinned;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(cleanup);
      detach();
      unsubscribe();
    },
  };
}
