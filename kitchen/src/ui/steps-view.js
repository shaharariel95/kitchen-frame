import { scaleStep } from '../recipes.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Full-screen step-by-step view in `overlayEl`. Tapping the dimmed background does nothing on purpose
// (wet hands); only the buttons move or close. סגירה calls `onClose` (back to the recipe card) when
// given; סיימנו on the last step closes everything. Returns a function that closes the view.
// Minutes mentioned in a step ("משרים 10 דקות") or null.
export const minutes = (text) => { const m = /(\d+)\s*דק/.exec(text); return m ? Number(m[1]) : null; };

export function openSteps(overlayEl, recipe, { portion = 1, onClose = null } = {}) {
  let i = 0;
  const last = recipe.steps.length - 1;

  function close() {
    overlayEl.hidden = true;
    overlayEl.innerHTML = '';
  }

  function render() {
    overlayEl.innerHTML =
      '<div class="steps-card">' +
      `<button class="close" type="button">סגירה</button>` +
      `<p class="steps-title">${esc(recipe.title)}</p>` +
      `<p class="steps-count">שלב ${i + 1} מתוך ${last + 1}` +
      (portion === 1 ? '' : `<span class="portion-note">${portion > 1 ? 'כמות כפולה' : 'חצי כמות'}</span>`) + '</p>' +
      `<p class="steps-text"><span>${scaleStep(recipe.steps[i], portion).map((p) => (p.scaled ? `<span class="scaled">${esc(p.text)}</span>` : esc(p.text))).join('')}</span></p>` +
      '<div class="steps-nav">' +
      `<button class="prev" type="button"${i === 0 ? ' disabled' : ''}>הקודם</button>` +
      (minutes(recipe.steps[i]) ? `<button class="prev timer-go" type="button">טיימר ${minutes(recipe.steps[i])} דק׳</button>` : '') +
      `<button class="next" type="button">${i === last ? 'סיימנו' : 'הבא'}</button>` +
      '</div></div>';
    overlayEl.querySelector('.close').addEventListener('click', () => (onClose ? onClose() : close()));
    const go = overlayEl.querySelector('.timer-go');
    if (go) {
      go.addEventListener('click', () => {
        const name = recipe.title.includes('שייק') ? 'שייק' : 'אחר';
        const ok = document.dispatchEvent(new CustomEvent('kitchen-timer', { cancelable: true, detail: { min: minutes(recipe.steps[i]), name } }));
        go.textContent = ok ? 'הטיימר רץ' : 'כבר רצים שני טיימרים';
        go.disabled = true;
      });
    }
    overlayEl.querySelector('.prev').addEventListener('click', () => { if (i > 0) { i -= 1; render(); } });
    overlayEl.querySelector('.next').addEventListener('click', () => {
      if (i === last) close(); else { i += 1; render(); }
    });
  }

  overlayEl.hidden = false;
  render();
  return close;
}
