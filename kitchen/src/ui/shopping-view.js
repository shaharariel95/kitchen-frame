// Shopping-list magnet: a card of things we usually buy (recipe ingredients + staples).
// Tap an item to mark it "to buy"; the magnet shows how many. "קנינו הכול" clears the list.
const KEY = 'kitchen.shopping.v1';
const STAPLES = ['חלב', 'לחם', 'ביצים', 'גבינה', 'חיתולים', 'מגבונים', 'פירות', 'ירקות'];
const CART_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11l2-8H6.2"/></svg>';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The list name for a recipe ingredient: its first word or two, without a trailing (note).
// "בננה בשלה" -> "בננה"; construct-state words ("חמאת שקדים", "שיבולת שועל") keep their second word.
const PAIR_HEADS = ['חמאת', 'שיבולת', 'מי', 'רסק', 'גבינת', 'שמן', 'קמח', 'פתיתי', 'זרעי'];
export const itemName = (name) => {
  const words = name.replace(/\s*\(.*\)$/, '').trim().split(/\s+/);
  return PAIR_HEADS.includes(words[0]) && words[1] ? `${words[0]} ${words[1]}` : words[0];
};

// Unique item names from the recipes, then the staples.
export function shoppingItems(recipes) {
  const out = [];
  for (const r of recipes) {
    for (const g of r.ingredients) {
      const name = itemName(g.name);
      if (!out.includes(name) && name !== 'מים') out.push(name);
    }
  }
  for (const s of STAPLES) if (!out.includes(s)) out.push(s);
  return out;
}

export function startShopping(magnetEl, overlayEl, { recipes, storage = window.localStorage }) {
  const items = shoppingItems(recipes);
  let need = [];
  try { need = (JSON.parse(storage.getItem(KEY)) || []).filter((n) => typeof n === 'string'); } catch (e) { need = []; }
  const save = () => { try { storage.setItem(KEY, JSON.stringify(need)); } catch (e) { /* ignore */ } };
  const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };
  const showMagnet = () => {
    magnetEl.innerHTML = CART_SVG + (need.length ? `<span class="badge">${need.length}</span>` : '');
  };

  function render() {
    overlayEl.innerHTML = '<div class="steps-card shop-card"><button class="close" type="button">סגירה</button>' +
      '<p class="steps-title">מה צריך לקנות</p><div class="shop-items">' +
      items.map((n) => `<button class="chip${need.includes(n) ? ' on' : ''}" type="button" data-n="${esc(n)}">${esc(n)}</button>`).join('') +
      '</div><div class="steps-nav"><button class="prev clear" type="button">קנינו הכול</button></div></div>';
    overlayEl.querySelector('.close').addEventListener('click', close);
    overlayEl.querySelector('.clear').addEventListener('click', () => { need = []; save(); showMagnet(); render(); });
    overlayEl.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
      const n = b.dataset.n;
      need = need.includes(n) ? need.filter((x) => x !== n) : [...need, n];
      save();
      showMagnet();
      render();
    }));
  }

  magnetEl.addEventListener('click', () => { if (overlayEl.hidden) { overlayEl.hidden = false; render(); } });
  // The recipe card can add its unticked ingredients ("kitchen-shop-add", detail: names).
  document.addEventListener('kitchen-shop-add', (e) => {
    for (const n of e.detail || []) if (n !== 'מים' && !need.includes(n)) need.push(n);
    save();
    showMagnet();
  });
  showMagnet();
}
