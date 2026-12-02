// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { startRecipes } from '../src/ui/recipe-view.js';

const recipes = [
  { id: 'a', title: 'א', ingredients: [{ name: 'בננה', amount: '1' }, { name: 'מלח', amount: 'קורט' }], steps: ['x', 'y', 'z'] },
  { id: 'b', title: 'ב', ingredients: [{ name: 'חלב', amount: 'חצי כוס' }], steps: ['x', 'y', 'z'] },
];
const ticks = { isTicked: () => false, toggle() {} };
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
const amounts = (el) => [...el.querySelectorAll('.amount')].map((n) => n.textContent);

describe('recipe card portion', () => {
  it('scales amounts, remembers the portion, marks the steps card and resets each morning', () => {
    document.body.innerHTML = '<div id="r"></div><div id="o" hidden></div>';
    const el = document.getElementById('r');
    const o = document.getElementById('o');
    const storage = memory();
    const view = startRecipes(el, o, { recipes, ticks, storage });
    expect(amounts(el)).toEqual(['1', 'קורט']);

    el.querySelector('.portion [data-f="2"]').click();
    expect(amounts(el)).toEqual(['2', 'קורט']);
    expect(el.querySelector('.portion .on').dataset.f).toBe('2');

    // a fresh card (after a reload) keeps the portion
    const el2 = document.createElement('div');
    startRecipes(el2, o, { recipes, ticks, storage });
    expect(amounts(el2)).toEqual(['2', 'קורט']);

    el.querySelector('.go').click();
    expect(o.querySelector('.portion-note').textContent).toBe('כמות כפולה');
    o.hidden = true; o.innerHTML = '';

    view.newDay();
    expect(view.current().id).toBe('b');
    expect(amounts(el)).toEqual(['חצי כוס']);
    expect(storage.getItem('kitchen.portion.v1')).toBe(null);
  });

  it('dots jump to a recipe', () => {
    document.body.innerHTML = '<div id="r"></div><div id="o" hidden></div>';
    const el = document.getElementById('r');
    const view = startRecipes(el, document.getElementById('o'), { recipes, ticks, storage: memory() });
    el.querySelector('.dot[data-n="1"]').click();
    expect(view.current().id).toBe('b');
    expect(el.querySelector('.dot.cur').dataset.n).toBe('1');
  });
});
