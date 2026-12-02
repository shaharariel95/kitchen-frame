import { isClockValid } from '../time.js';

// Baby log magnet: when did the little one last eat, and when was the last diaper change.
// The magnet shows the time since the last meal; tapping opens a card to stamp "now".
const KEY = 'kitchen.baby.v1';
const BOTTLE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M10 2h4M9.5 5h5l-.5-3h-4z"/><rect x="7.5" y="7" width="9" height="15" rx="3"/><path d="M7.5 12h9M7.5 16h9"/></svg>';
const EVENTS = [
  { key: 'fed', title: 'ארוחה אחרונה', action: 'אכלה עכשיו' },
  { key: 'diaper', title: 'חיתול אחרון', action: 'הוחלף עכשיו' },
];
const pad2 = (n) => String(n).padStart(2, '0');

export function since(ms) {
  const min = Math.max(0, Math.floor(ms / 60000));
  return min < 60 ? `${min} דק׳` : `${Math.floor(min / 60)}:${pad2(min % 60)} שע׳`;
}

function load(storage) {
  try { return JSON.parse(storage.getItem(KEY)) || {}; } catch (e) { return {}; }
}

export function startBaby(magnetEl, overlayEl, { storage = window.localStorage, now = () => new Date() } = {}) {
  let state = load(storage);
  const save = () => { try { storage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } };
  const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };

  function showMagnet() {
    const t = now();
    const ok = isClockValid(t) && typeof state.fed === 'number';
    magnetEl.innerHTML = ok ? `${BOTTLE_SVG}<span>${since(t - state.fed).replace(' דק׳', '′').replace(' שע׳', '')}</span>` : BOTTLE_SVG;
  }

  function line(e, t) {
    const at = state[e.key];
    if (typeof at !== 'number') return 'עוד לא נרשם';
    const d = new Date(at);
    return `לפני ${since(t - at)} (ב־${pad2(d.getHours())}:${pad2(d.getMinutes())})`;
  }

  function open() {
    if (!overlayEl.hidden) return;
    const render = () => {
      const t = now();
      overlayEl.innerHTML = '<div class="steps-card baby-card"><button class="close" type="button">סגירה</button>' +
        '<p class="steps-title">יומן הקטנה</p><div class="baby-rows">' +
        EVENTS.map((e) => `<div class="baby-row"><span class="baby-what">${e.title}<small>${line(e, t)}</small></span>` +
          `<button class="next stamp" type="button" data-key="${e.key}"${isClockValid(t) ? '' : ' disabled'}>${e.action}</button></div>`).join('') +
        '</div></div>';
      overlayEl.querySelector('.close').addEventListener('click', close);
      overlayEl.querySelectorAll('.stamp').forEach((b) => b.addEventListener('click', () => {
        state[b.dataset.key] = now().getTime();
        save();
        showMagnet();
        render();
      }));
    };
    overlayEl.hidden = false;
    render();
  }

  magnetEl.addEventListener('click', open);
  showMagnet();
  setInterval(showMagnet, 30 * 1000);
}
