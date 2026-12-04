import { photoUrl, photoCaption, saverLayout, BIRTH } from '../photos.js';
import { ageText } from '../time.js';
import { onSettingsChange } from '../settings.js';
import { attachSwipe } from '../swipe.js';

const EMPTY_RETRY_MS = 15 * 1000;
const CLEANUP_MS = 1000;

const EMPTY_HTML =
  '<div class="empty"><p class="hint">אין עדיין תמונות</p>' +
  '<p class="sub">מוסיפים מהמחשב לתיקייה <bdi dir="ltr">Pictures/HomeHQ</bdi></p></div>';

// Fills the polaroid `el` (.frame + .caption inside) from `deck` and rotates it every photoMin minutes.
// `settings` is the loaded settings object; later changes arrive through `onSettings`. `onPair(up)`
// hears when the then-and-now screen comes up or goes away, `onLayout('land'|'cols')` the screensaver
// layout of each photo as it appears.
export function startPhotos(el, { deck, settings, onSettings = onSettingsChange, onPair = () => {}, onLayout = () => {} }) {
  const frame = el.querySelector('.frame');
  const caption = el.querySelector('.caption');
  const backdrop = el.querySelector('.backdrop'); // blurred copy behind the screensaver photo
  const heart = el.querySelector('.heart'); // favourite toggle by the caption
  let showing = null; // id of the photo on screen
  let photoMin = settings.photoMin;
  let timer = null;
  let cleanup = null;
  let stopped = false;
  let epoch = 0; // bumped by a swipe so a rescan already in flight does not advance again
  let token = 0; // identifies the photo currently being shown
  let errors = 0; // consecutive photos that failed to load
  let pinned = false; // a long-press keeps the current photo on screen
  let pair = false; // the then-and-now split screen is up

  function setPair(up) {
    if (pair !== up) onPair(up);
    pair = up;
  }

  function clearFrame() {
    clearTimeout(cleanup);
    frame.querySelectorAll('img, .empty, .pair').forEach((n) => n.remove());
    setPair(false);
  }

  function showEmpty() {
    token += 1;
    clearFrame();
    frame.insertAdjacentHTML('beforeend', EMPTY_HTML);
    caption.textContent = '';
    if (backdrop) backdrop.removeAttribute('src');
    setHeart(null);
    onLayout('cols');
  }

  function setHeart(id) {
    showing = id;
    if (!heart) return;
    heart.hidden = id === null || !deck.isFav;
    heart.classList.toggle('on', id !== null && !!deck.isFav && deck.isFav(id));
  }

  function show(item) {
    if (!item) return showEmpty();
    const mine = ++token;
    frame.querySelectorAll('.empty, .pair').forEach((n) => n.remove());
    setPair(false);
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.addEventListener('load', () => {
      if (mine !== token) return;
      errors = 0;
      img.classList.add('in');
      const c = photoCaption(item, new Date());
      // A number never ends a line apart from its unit ("11 חודשים").
      caption.innerHTML = `<span class="main">${c.main}</span>` + (c.sub ? `<span class="ago">${c.sub.replace(/(\d) /g, '$1 ')}</span>` : '');
      onLayout(saverLayout(img.naturalWidth, img.naturalHeight));
      setHeart(item.id);
      if (backdrop) backdrop.src = img.src;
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
      // After the then-and-now screen the slideshow carries on from the photo it interrupted.
      if (!first && !pinned && !pair) { errors = 0; deck.next(); }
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

  // The heart is its own button: it never flips, pins or opens the screensaver.
  if (heart) {
    heart.addEventListener('click', (e) => {
      e.stopPropagation();
      if (showing !== null && deck.toggleFav) heart.classList.toggle('on', deck.toggleFav(showing));
    });
  }

  const detach = attachSwipe(el, { onLeft: () => flip(() => deck.next()), onRight: () => flip(() => deck.prev()) });
  const unsubscribe = onSettings((s) => { photoMin = s.photoMin; });

  // "Then and now": two photos side by side for one photo interval.
  function showPair(p) {
    token += 1;
    clearFrame();
    const half = (item, label) => {
      const at = item.taken || item.mtime;
      const age = at > 0 ? ageText(BIRTH, new Date(at)) : '';
      return `<figure><img alt="" src="${photoUrl(item.id)}"><figcaption>${label}${age ? `<span>${age}</span>` : ''}</figcaption></figure>`;
    };
    frame.insertAdjacentHTML('beforeend', `<div class="pair">${half(p.then, 'לפני שנה')}${half(p.now, 'היום')}</div>`);
    caption.textContent = '';
    if (backdrop) backdrop.removeAttribute('src');
    setHeart(null);
    setPair(true);
    epoch += 1;
    schedule(photoMin * 60 * 1000);
  }

  tick(true);
  return {
    showPair,
    // Back to the normal photo (on wake, the polaroid has no room for two).
    endPair() { if (pair) { epoch += 1; show(deck.current()); schedule(photoMin * 60 * 1000); } },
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
