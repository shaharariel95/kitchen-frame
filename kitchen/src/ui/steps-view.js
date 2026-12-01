const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Full-screen step-by-step view in `overlayEl`. Tapping the dimmed background does nothing on purpose
// (wet hands); only the buttons move or close. Returns a function that closes the view.
export function openSteps(overlayEl, recipe) {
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
      `<p class="steps-count">שלב ${i + 1} מתוך ${last + 1}</p>` +
      `<p class="steps-text">${esc(recipe.steps[i])}</p>` +
      '<div class="steps-nav">' +
      `<button class="prev" type="button"${i === 0 ? ' disabled' : ''}>הקודם</button>` +
      `<button class="next" type="button">${i === last ? 'סיימנו' : 'הבא'}</button>` +
      '</div></div>';
    overlayEl.querySelector('.close').addEventListener('click', close);
    overlayEl.querySelector('.prev').addEventListener('click', () => { if (i > 0) { i -= 1; render(); } });
    overlayEl.querySelector('.next').addEventListener('click', () => {
      if (i === last) close(); else { i += 1; render(); }
    });
  }

  overlayEl.hidden = false;
  render();
  return close;
}
