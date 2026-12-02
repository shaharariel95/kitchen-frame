import { loadSettings, saveSettings } from '../settings.js';

const SAVER_CHOICES = [5, 10, 15, 30, 60];
const PHOTO_CHOICES = [1, 2, 5, 10, 30];
const STEP_MIN = 15;
const DOORS = { mint: 'מנטה', sky: 'תכלת', rose: 'ורוד', sand: 'חול' };

// Next/previous value in a choice list (clamped at the ends).
function stepChoice(list, value, dir, wrap = false) {
  let i = list.indexOf(value);
  if (wrap && i >= 0) return list[(i + dir + list.length) % list.length];
  if (i < 0) i = list.findIndex((v) => v >= value);
  if (i < 0) i = list.length - 1;
  return list[Math.max(0, Math.min(list.length - 1, i + dir))];
}

// 'HH:MM' moved by dir * 15 minutes, wrapping around midnight.
export function stepTime(hhmm, dir) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (((h * 60 + m + dir * STEP_MIN) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

const ROWS = [
  { key: 'screensaverMin', label: 'שומר מסך אחרי', show: (v) => `${v} דק׳`, step: (v, d) => stepChoice(SAVER_CHOICES, v, d) },
  { key: 'photoMin', label: 'תמונה חדשה כל', show: (v) => `${v} דק׳`, step: (v, d) => stepChoice(PHOTO_CHOICES, v, d) },
  { key: 'nightStart', label: 'מצב לילה מ־', show: (v) => v, step: stepTime },
  { key: 'nightEnd', label: 'עד', show: (v) => v, step: stepTime },
  { key: 'photoOrder', label: 'סדר התמונות', show: (v) => (v === 'date' ? 'מהחדשה' : 'מעורבב'), step: (v) => (v === 'date' ? 'shuffle' : 'date') },
  { key: 'door', label: 'צבע הדלת', show: (v) => DOORS[v], step: (v, d) => stepChoice(Object.keys(DOORS), v, d, true) },
];

// Gear magnet opens the settings card in overlayEl. Only one overlay at a time:
// the gear does nothing while another overlay (e.g. the recipe steps) is open.
export function startSettings(gearEl, overlayEl, { load = loadSettings, save = saveSettings, photoCount = () => null } = {}) {
  function open() {
    if (!overlayEl.hidden) return;
    const draft = load();
    const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };
    const render = () => {
      overlayEl.innerHTML =
        '<div class="steps-card settings-card"><p class="steps-title">הגדרות</p>' +
        (photoCount() ? `<p class="steps-count">${photoCount()} תמונות במסגרת</p>` : '') +
        '<div class="settings-rows">' +
        ROWS.map((r) =>
          `<div class="settings-row" data-key="${r.key}"><span class="settings-label">${r.label}</span>` +
          '<button class="minus" type="button" aria-label="פחות">−</button>' +
          `<span class="settings-value">${r.show(draft[r.key])}</span>` +
          '<button class="plus" type="button" aria-label="יותר">+</button></div>').join('') +
        '</div><div class="steps-nav"><button class="prev cancel" type="button">ביטול</button>' +
        '<button class="next save" type="button">שמירה</button></div></div>';
      overlayEl.querySelectorAll('.settings-row').forEach((row) => {
        const r = ROWS.find((x) => x.key === row.dataset.key);
        row.querySelector('.minus').addEventListener('click', () => { draft[r.key] = r.step(draft[r.key], -1); render(); });
        row.querySelector('.plus').addEventListener('click', () => { draft[r.key] = r.step(draft[r.key], 1); render(); });
      });
      overlayEl.querySelector('.cancel').addEventListener('click', close);
      overlayEl.querySelector('.save').addEventListener('click', () => { save(draft); close(); });
    };
    overlayEl.hidden = false;
    render();
  }
  gearEl.addEventListener('click', open);
  return { open };
}
