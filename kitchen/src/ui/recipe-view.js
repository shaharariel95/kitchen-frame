import { itemName } from './shopping-view.js';
import { attachSwipe } from '../swipe.js';
import { openSteps } from './steps-view.js';

const KEY = 'kitchen.recipe.v1';
const FAV_KEY = 'kitchen.fav.v1';
const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C1 8.4 3.2 5 6.6 5c2.1 0 3.7 1.2 4.6 2.6l.8 1.2.8-1.2C13.7 6.2 15.3 5 17.4 5 20.8 5 23 8.4 21.6 11.7 19.5 16.4 12 21 12 21z"/></svg>';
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

// Fills the index card `el` (keeps its .tape) with the current recipe; swipe changes recipe,
// tapping an ingredient row toggles its tick, the button opens the step view in `overlayEl`.
export function startRecipes(el, overlayEl, { recipes, ticks, storage = defaultStorage() }) {
  let index = loadIndex(storage, recipes.length);
  let favs = [];
  try { favs = JSON.parse((storage && storage.getItem(FAV_KEY)) || '[]'); } catch (e) { favs = []; }
  if (!Array.isArray(favs)) favs = [];
  let moved = false;
  let start = null;

  function render() {
    const r = recipes[index];
    const rows = r.ingredients.map((g, n) => {
      const on = ticks.isTicked(r.id, n);
      return `<li data-i="${n}" class="${on ? 'on' : ''}" role="checkbox" aria-checked="${on}">` +
        `<span class="box">${on ? CHECK_SVG : ''}</span>` +
        `<span class="name">${esc(g.name)}</span><span class="amount">${esc(g.amount)}</span></li>`;
    }).join('');
    const dots = recipes.map((_, n) => `<i class="${n === index ? 'cur' : ''}"></i>`).join('');
    el.innerHTML =
      '<div class="tape"></div>' +
      `<div class="head"><button class="fav${favs.includes(r.id) ? ' on' : ''}" type="button" aria-label="מועדף">${HEART_SVG}</button><h2>${esc(r.title)}</h2><button class="go" type="button">בואו נכין</button></div>` +
      `<ul>${rows}</ul><div class="dots">${dots}</div>` +
      '<button class="to-list" type="button">חסר משהו? לרשימה</button>';
  }

  function go(delta) {
    index = (index + delta + recipes.length) % recipes.length;
    try { if (storage) storage.setItem(KEY, String(index)); } catch (e) { /* ignore */ }
    render();
  }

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
      const b = e.target.closest('.to-list');
      b.textContent = names.length ? 'נוסף לרשימה' : 'הכול מסומן';
      setTimeout(() => { if (b.isConnected) b.textContent = 'חסר משהו? לרשימה'; }, 2500);
      return;
    }
    if (e.target.closest('.fav')) {
      const id = recipes[index].id;
      favs = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
      try { if (storage) storage.setItem(FAV_KEY, JSON.stringify(favs)); } catch (err) { /* ignore */ }
      render();
      return;
    }
    const dot = e.target.closest('.dots i');
    if (dot) { go([...dot.parentNode.children].indexOf(dot) - index); return; }
    if (e.target.closest('.go')) {
      openSteps(overlayEl, recipes[index]);
      return;
    }
    const li = e.target.closest('li');
    if (!li || moved) return; // a swipe that started on a row is not a tap
    ticks.toggle(recipes[index].id, Number(li.dataset.i));
    render();
  });

  attachSwipe(el, { onLeft: () => go(1), onRight: () => go(-1) });
  render();
  // Smoothie of the day: the next favourite if there are favourites, else simply the next recipe.
  function nextOfDay() {
    const fav = recipes.map((r, i) => (favs.includes(r.id) ? i : -1)).filter((i) => i >= 0);
    if (!fav.length) return go(1);
    const after = fav.find((i) => i > index);
    go((after === undefined ? fav[0] : after) - index);
  }
  return { redraw: render, next: nextOfDay, current: () => recipes[index] };
}
