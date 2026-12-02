import { HEART_SVG } from '../icons.js';
import { itemName } from './shopping-view.js';
import { attachSwipe } from '../swipe.js';
import { openSteps } from './steps-view.js';
import { scaleAmount } from '../recipes.js';

const KEY = 'kitchen.recipe.v1';
const FAV_KEY = 'kitchen.fav.v1';
const PORTION_KEY = 'kitchen.portion.v1';
const PORTIONS = [[0.5, '×½'], [1, '×1'], [2, '×2']];
const LIST_TEXT = 'חסר? לרשימה';
const CART_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11l2-8H6.2"/></svg>';
const TAP_SLOP = 12; // px a finger may move and still count as a tap

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CHECK_SVG =
  '<svg class="check" viewBox="0 0 32 32" fill="none" stroke="#E0475B" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M5 17c3 2.6 5 5 7 8 4-9 9-14 16-19"/></svg>';

function defaultStorage() {
  try { return window.localStorage; } catch (e) { return null; }
}

function loadIndex(storage, count) {
  try {
    const n = Number(storage && storage.getItem(KEY));
    if (Number.isInteger(n) && n >= 0 && n < count) return n;
  } catch (e) { /* unavailable storage */ }
  return 0;
}

export const BLENDER_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M6 3h12l-2 11H8z"/><path d="M8 14h8l1 3H7z"/><rect x="6" y="17" width="12" height="4" rx="1.5"/><path d="M10 6h5M10 9h4"/></svg>';

// The שייק magnet `magnetEl` opens the recipe as a big taped index card in `overlayEl`. Swipe changes
// recipe, tapping an ingredient row toggles its tick, בואו נכין opens the steps (whose סגירה comes back
// here). While ingredients are ticked the magnet shows the progress ("2/5").
export function startRecipes(magnetEl, overlayEl, { recipes, ticks, storage = defaultStorage() }) {
  let el = null; // the open card, or null
  let index = loadIndex(storage, recipes.length);
  let favs = [];
  try { favs = JSON.parse((storage && storage.getItem(FAV_KEY)) || '[]'); } catch (e) { favs = []; }
  if (!Array.isArray(favs)) favs = [];
  let portion = 1;
  try { portion = Number(storage && storage.getItem(PORTION_KEY)) || 1; } catch (e) { portion = 1; }
  if (!PORTIONS.some(([f]) => f === portion)) portion = 1;
  let moved = false;
  let start = null;

  function setPortion(f) {
    portion = f;
    try { if (storage) storage.setItem(PORTION_KEY, String(f)); } catch (e) { /* ignore */ }
    render();
  }

  function badge() {
    const r = recipes[index];
    const done = r.ingredients.filter((g, n) => ticks.isTicked(r.id, n)).length;
    magnetEl.innerHTML = BLENDER_SVG + (done ? `<span class="badge" dir="ltr">${done}/${r.ingredients.length}</span>` : '');
  }

  function render() {
    badge();
    if (!el || !el.isConnected) { el = null; return; }
    const r = recipes[index];
    const rows = r.ingredients.map((g, n) => {
      const on = ticks.isTicked(r.id, n);
      return `<li data-i="${n}" class="${on ? 'on' : ''}" role="checkbox" aria-checked="${on}">` +
        `<span class="box">${on ? CHECK_SVG : ''}</span>` +
        `<span class="name">${esc(g.name)}</span><span class="amount">${esc(scaleAmount(g.amount, portion))}</span></li>`;
    }).join('');
    const dots = recipes.map((_, n) =>
      `<button class="dot${n === index ? ' cur' : ''}" type="button" data-n="${n}" aria-label="מתכון ${n + 1}"><i></i></button>`).join('');
    const sizes = PORTIONS.map(([f, label]) =>
      `<button class="${f === portion ? 'on' : ''}" type="button" data-f="${f}">${label}</button>`).join('');
    el.innerHTML =
      '<div class="tape"></div><button class="close" type="button">סגירה</button>' +
      `<div class="head"><button class="fav${favs.includes(r.id) ? ' on' : ''}" type="button" aria-label="מועדף">${HEART_SVG}</button><h2>${esc(r.title)}</h2><button class="go" type="button">בואו נכין</button></div>` +
      `<ul>${rows}</ul>` +
      `<div class="foot"><div class="portion" dir="ltr" role="group" aria-label="כמות">${sizes}</div>` +
      `<div class="dots">${dots}</div><button class="to-list" type="button">${CART_SVG}<span>${LIST_TEXT}</span></button></div>`;
  }

  function go(delta) {
    index = (index + delta + recipes.length) % recipes.length;
    try { if (storage) storage.setItem(KEY, String(index)); } catch (e) { /* ignore */ }
    render();
  }

  function close() { el = null; overlayEl.hidden = true; overlayEl.innerHTML = ''; }

  // Opens the card in the overlay (also the way back from the steps).
  function open() {
    el = document.createElement('div');
    el.className = 'recipe-card';
    el.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; moved = false; });
    el.addEventListener('pointermove', (e) => {
      if (start && (Math.abs(e.clientX - start.x) > TAP_SLOP || Math.abs(e.clientY - start.y) > TAP_SLOP)) moved = true;
    });
    el.addEventListener('pointerup', (e) => {
      if (start && (Math.abs(e.clientX - start.x) > TAP_SLOP || Math.abs(e.clientY - start.y) > TAP_SLOP)) moved = true;
    });

    el.addEventListener('click', (e) => {
      if (e.target.closest('.to-list')) {
        const r = recipes[index];
        const names = r.ingredients.filter((g, n) => !ticks.isTicked(r.id, n)).map((g) => itemName(g.name));
        document.dispatchEvent(new CustomEvent('kitchen-shop-add', { detail: names }));
        const t = e.target.closest('.to-list').querySelector('span');
        t.textContent = names.length ? 'נוסף לרשימה' : 'הכול מסומן';
        setTimeout(() => { if (t.isConnected) t.textContent = LIST_TEXT; }, 2500);
        return;
      }
      if (e.target.closest('.fav')) {
        const id = recipes[index].id;
        favs = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
        try { if (storage) storage.setItem(FAV_KEY, JSON.stringify(favs)); } catch (err) { /* ignore */ }
        render();
        return;
      }
      const dot = e.target.closest('.dot');
      if (dot) { if (!moved) go(Number(dot.dataset.n) - index); return; }
      const size = e.target.closest('.portion button');
      if (size) { if (!moved) setPortion(Number(size.dataset.f)); return; }
      if (e.target.closest('.close')) { close(); return; }
      if (e.target.closest('.go')) {
        el = null;
        openSteps(overlayEl, recipes[index], { portion, onClose: open });
        return;
      }
      const li = e.target.closest('li');
      if (!li || moved) return; // a swipe that started on a row is not a tap
      ticks.toggle(recipes[index].id, Number(li.dataset.i));
      render();
    });
    attachSwipe(el, { onLeft: () => go(1), onRight: () => go(-1) });
    overlayEl.innerHTML = '';
    overlayEl.appendChild(el);
    overlayEl.hidden = false;
    render();
  }

  magnetEl.addEventListener('click', () => { if (overlayEl.hidden) open(); });
  render();
  // Smoothie of the day: the next favourite if there are favourites, else simply the next recipe.
  function nextOfDay() {
    const fav = recipes.map((r, i) => (favs.includes(r.id) ? i : -1)).filter((i) => i >= 0);
    if (!fav.length) return go(1);
    const after = fav.find((i) => i > index);
    go((after === undefined ? fav[0] : after) - index);
  }
  // Each morning: back to a normal portion and on to the next smoothie.
  function newDay() {
    portion = 1;
    try { if (storage) storage.removeItem(PORTION_KEY); } catch (e) { /* ignore */ }
    nextOfDay();
  }
  return { redraw: render, next: nextOfDay, newDay, open, current: () => recipes[index] };
}
