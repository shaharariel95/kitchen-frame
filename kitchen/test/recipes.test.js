// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import recipes, { validateRecipes } from '../src/recipes.js';
import { createTicks } from '../src/ticks.js';
import { startRecipes } from '../src/ui/recipe-view.js';

describe('recipes', () => {
  it('6 valid recipes', () => {
    expect(validateRecipes(recipes)).toEqual([]);
    expect(new Set(recipes.map((r) => r.id)).size).toBe(6);
  });

  it('validator reports problems', () => {
    expect(validateRecipes([{ id: 'x', title: 'א'.repeat(21), ingredients: [], steps: ['a'] }]).length).toBeGreaterThan(2);
  });

  it('no forbidden words', () => {
    const text = JSON.stringify(recipes);
    for (const w of ['דבש', 'סוכר', 'סירופ', 'אגוז', 'חלב פרה']) expect(text).not.toContain(w);
  });
});

function memStorage() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
}
function fire(el, type, x, y) {
  const e = new Event(type, { bubbles: true });
  Object.assign(e, { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', button: 0 });
  el.dispatchEvent(e);
}

describe('recipe view', () => {
  function setup() {
    document.body.innerHTML = '<button id="shake"></button><div id="overlay" hidden></div>';
    const magnet = document.getElementById('shake');
    const overlay = document.getElementById('overlay');
    const storage = memStorage();
    const ticks = createTicks({ storage, now: () => new Date('2026-12-02T10:00:00'), nightEnd: '06:30' });
    startRecipes(magnet, overlay, { recipes, ticks, storage });
    magnet.click();
    const el = overlay.querySelector('.recipe-card');
    return { el, magnet, overlay, ticks, storage };
  }

  it('the magnet opens the card; סגירה closes it; ticks show as a badge on the magnet', () => {
    const { el, magnet, overlay } = setup();
    expect(overlay.hidden).toBe(false);
    expect(magnet.querySelector('.badge')).toBeNull();
    el.querySelectorAll('li')[0].click();
    el.querySelectorAll('li')[2].click();
    expect(magnet.querySelector('.badge').textContent).toBe(`2/${recipes[0].ingredients.length}`);
    el.querySelector('.close').click();
    expect(overlay.hidden).toBe(true);
    expect(magnet.querySelector('.badge').textContent).toBe(`2/${recipes[0].ingredients.length}`);
    magnet.click();
    overlay.querySelectorAll('.recipe-card li')[0].click();
    overlay.querySelectorAll('.recipe-card li')[2].click();
    expect(magnet.querySelector('.badge')).toBeNull();
  });

  it('סגירה on the steps goes back to the recipe card', () => {
    const { el, overlay } = setup();
    el.querySelector('.go').click();
    expect(overlay.querySelector('.recipe-card')).toBeNull();
    overlay.querySelector('.close').click();
    expect(overlay.hidden).toBe(false);
    expect(overlay.querySelector('.recipe-card h2').textContent).toBe(recipes[0].title);
  });

  it('tap toggles a tick', () => {
    const { el, ticks } = setup();
    const row = el.querySelector('li');
    fire(row, 'pointerdown', 300, 400); fire(row, 'pointerup', 301, 400); row.click();
    expect(ticks.isTicked(recipes[0].id, 0)).toBe(true);
  });

  it('a short drag that starts on a row (not a swipe) is not a tap', () => {
    const { el, ticks } = setup();
    const row = el.querySelectorAll('li')[1];
    fire(row, 'pointerdown', 400, 450); fire(row, 'pointerup', 440, 452);
    expect(row.isConnected).toBe(true); // 40px is not a swipe: the row is still the live one
    row.click();
    expect(ticks.isTicked(recipes[0].id, 1)).toBe(false);
  });

  it('a full swipe that starts on a row does not tick the row under the trailing click', () => {
    const { el, ticks } = setup();
    const row = el.querySelectorAll('li')[1];
    fire(row, 'pointerdown', 400, 450); fire(row, 'pointerup', 250, 452);
    expect(el.querySelector('h2').textContent).toBe(recipes[1].title);
    el.querySelectorAll('li')[1].click(); // the click that follows the swipe lands on a live row
    expect(ticks.isTicked(recipes[0].id, 1)).toBe(false);
    expect(ticks.isTicked(recipes[1].id, 1)).toBe(false);
  });

  it('left swipe goes to next recipe and persists', () => {
    const { el, storage } = setup();
    fire(el, 'pointerdown', 400, 400); fire(el, 'pointerup', 250, 400);
    expect(el.querySelector('h2').textContent).toBe(recipes[1].title);
    expect(storage.getItem('kitchen.recipe.v1')).toBe('1');
  });

  it('step view walks through steps and closes on last', () => {
    const { el, overlay } = setup();
    el.querySelector('.go').click();
    expect(overlay.hidden).toBe(false);
    const n = recipes[0].steps.length;
    expect(overlay.textContent).toContain(`שלב 1 מתוך ${n}`);
    for (let i = 1; i < n; i++) overlay.querySelector('.next').click();
    expect(overlay.querySelector('.next').textContent).toBe('סיימנו');
    overlay.querySelector('.next').click();
    expect(overlay.hidden).toBe(true);
  });

  it('tapping outside the card does not close the step view', () => {
    const { el, overlay } = setup();
    el.querySelector('.go').click();
    overlay.click();
    expect(overlay.hidden).toBe(false);
  });
});
