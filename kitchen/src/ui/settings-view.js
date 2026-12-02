import { loadSettings, saveSettings } from '../settings.js';

const SAVER_CHOICES = [5, 10, 15, 30, 60];
const PHOTO_CHOICES = [1, 2, 5, 10, 30];
const STEP_MIN = 15;
const DOORS = { mint: 'מנטה', sky: 'תכלת', rose: 'ורוד', sand: 'חול' };

// Next/previous value in a choice list (clamped at the ends).
function stepChoice(list, value, dir) {
  let i = list.indexOf(value);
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

const STEPPERS = {
  screensaverMin: { show: (v) => `${v} דק׳`, step: (v, d) => stepChoice(SAVER_CHOICES, v, d) },
  photoMin: { show: (v) => `${v} דק׳`, step: (v, d) => stepChoice(PHOTO_CHOICES, v, d) },
  nightStart: { show: (v) => v, step: stepTime },
  nightEnd: { show: (v) => v, step: stepTime },
  nightBrightness: { show: (v) => String(v), step: (v, d) => Math.min(100, Math.max(10, v + d * 10)) },
};
const ORDERS = { shuffle: 'מעורבב', date: 'מהחדשה' };
// Door swatches use each door's middle enamel colour.
const DOOR_COLOURS = { mint: '#D7ECE4', sky: '#D6E6F5', rose: '#F3DDE4', sand: '#EFE4CF' };

const stepper = (key, value) =>
  `<span class="stepper" data-key="${key}"><button class="minus" type="button" aria-label="פחות">−</button>` +
  `<span class="settings-value">${STEPPERS[key].show(value)}</span>` +
  '<button class="plus" type="button" aria-label="יותר">+</button></span>';
const row = (label, inner) => `<div class="settings-row"><span class="settings-label">${label}</span>${inner}</div>`;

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
        row('שומר מסך אחרי', stepper('screensaverMin', draft.screensaverMin)) +
        row('תמונה חדשה כל', stepper('photoMin', draft.photoMin)) +
        row('מצב לילה', `${stepper('nightStart', draft.nightStart)}<span class="settings-and${draft.nightStart === draft.nightEnd ? ' off' : ''}">${draft.nightStart === draft.nightEnd ? 'כבוי' : 'עד'}</span>${stepper('nightEnd', draft.nightEnd)}`) +
        row('בהירות בלילה', stepper('nightBrightness', draft.nightBrightness)) +
        row('סדר התמונות', '<span class="seg" data-key="photoOrder">' + Object.keys(ORDERS).map((k) =>
          `<button class="${draft.photoOrder === k ? 'on' : ''}" type="button" data-v="${k}">${ORDERS[k]}</button>`).join('') + '</span>') +
        row('צבע הדלת', '<span class="swatches" data-key="door">' + Object.keys(DOORS).map((k) =>
          `<button class="swatch${draft.door === k ? ' on' : ''}" type="button" data-v="${k}" aria-label="${DOORS[k]}" style="background:${DOOR_COLOURS[k]}"></button>`).join('') + '</span>') +
        '</div><div class="steps-nav"><button class="prev cancel" type="button">ביטול</button>' +
        '<button class="next save" type="button">שמירה</button></div></div>';
      overlayEl.querySelectorAll('.stepper').forEach((el) => {
        const key = el.dataset.key;
        el.querySelector('.minus').addEventListener('click', () => { draft[key] = STEPPERS[key].step(draft[key], -1); render(); });
        el.querySelector('.plus').addEventListener('click', () => { draft[key] = STEPPERS[key].step(draft[key], 1); render(); });
      });
      overlayEl.querySelectorAll('.seg button, .swatches button').forEach((b) => b.addEventListener('click', () => {
        draft[b.parentNode.dataset.key] = b.dataset.v;
        render();
      }));
      overlayEl.querySelector('.cancel').addEventListener('click', close);
      overlayEl.querySelector('.save').addEventListener('click', () => { save(draft); close(); });
    };
    overlayEl.hidden = false;
    render();
  }
  gearEl.addEventListener('click', open);
  return { open };
}
