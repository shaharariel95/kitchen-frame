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
    document.body.innerHTML = '<button id="m"></button><div id="o" hidden></div>';
    const m = document.getElementById('m');
    const o = document.getElementById('o');
    const storage = memory();
    const view = startRecipes(m, o, { recipes, ticks, storage });
    m.click();
    const el = o.querySelector('.recipe-card');
    expect(amounts(el)).toEqual(['1', 'קורט']);

    el.querySelector('.portion [data-f="2"]').click();
    expect(amounts(el)).toEqual(['2', 'קורט']);
    expect(el.querySelector('.portion .on').dataset.f).toBe('2');

    // a fresh card (after a reload) keeps the portion
    o.hidden = true; o.innerHTML = '';
    const m2 = document.createElement('button');
    startRecipes(m2, o, { recipes, ticks, storage });
    m2.click();
    expect(amounts(o)).toEqual(['2', 'קורט']);

    o.querySelector('.go').click();
    expect(o.querySelector('.portion-note').textContent).toBe('כמות כפולה');
    o.hidden = true; o.innerHTML = '';

    view.newDay();
    expect(view.current().id).toBe('b');
    m.click();
    expect(amounts(o)).toEqual(['חצי כוס']);
    expect(storage.getItem('kitchen.portion.v1')).toBe(null);
  });

  it('dots jump to a recipe', () => {
    document.body.innerHTML = '<button id="m"></button><div id="o" hidden></div>';
    const view = startRecipes(document.getElementById('m'), document.getElementById('o'), { recipes, ticks, storage: memory() });
    view.open();
    const el = document.querySelector('.recipe-card');
    el.querySelector('.dot[data-n="1"]').click();
    expect(view.current().id).toBe('b');
    expect(el.querySelector('.dot.cur').dataset.n).toBe('1');
  });
});
