import { describe, it, expect } from 'vitest';
import recipes, { scaleStep } from '../src/recipes.js';

const render = (text, f) => scaleStep(text, f).map((p) => (p.scaled ? `[${p.text}]` : p.text)).join('');

// Every step sentence that has an amount in it, with the expected text at ×½ and ×2
// ([...] marks a rewritten amount). All other sentences must come back unchanged.
const EXPECTED = {
  'מוסיפים חצי כוס מים וטוחנים עד שהכול חלק לגמרי.': ['מוסיפים [רבע כוס] מים וטוחנים עד שהכול חלק לגמרי.', 'מוסיפים [כוס] מים וטוחנים עד שהכול חלק לגמרי.'],
  'מוסיפים חצי כוס מים וטוחנים עד לקבלת משקה חלק.': ['מוסיפים [רבע כוס] מים וטוחנים עד לקבלת משקה חלק.', 'מוסיפים [כוס] מים וטוחנים עד לקבלת משקה חלק.'],
  "מערבבים את הצ'יה עם 3 כפות מים ומחכים 10 דקות, עד שהיא מתעבה לג'ל.": ["מערבבים את הצ'יה עם [כף וחצי] מים ומחכים 10 דקות, עד שהיא מתעבה לג'ל.", "מערבבים את הצ'יה עם [6 כפות] מים ומחכים 10 דקות, עד שהיא מתעבה לג'ל."],
  'מוסיפים חצי כוס מים וטוחנים היטב עד שאין גרגירים שלמים.': ['מוסיפים [רבע כוס] מים וטוחנים היטב עד שאין גרגירים שלמים.', 'מוסיפים [כוס] מים וטוחנים היטב עד שאין גרגירים שלמים.'],
  'מוסיפים רבע כוס מים וטוחנים עד שהכול חלק.': ['מוסיפים [2 כפות] מים וטוחנים עד שהכול חלק.', 'מוסיפים [חצי כוס] מים וטוחנים עד שהכול חלק.'],
  'מוסיפים חצי כוס מים וטוחנים עד שהמשקה חלק.': ['מוסיפים [רבע כוס] מים וטוחנים עד שהמשקה חלק.', 'מוסיפים [כוס] מים וטוחנים עד שהמשקה חלק.'],
  'מוסיפים חצי כוס מים וטוחנים עד שהמשקה חלק וקטיפתי.': ['מוסיפים [רבע כוס] מים וטוחנים עד שהמשקה חלק וקטיפתי.', 'מוסיפים [כוס] מים וטוחנים עד שהמשקה חלק וקטיפתי.'],
};

describe('scaleStep on every real step', () => {
  const steps = [...new Set(recipes.flatMap((r) => r.steps))];

  it('covers every sentence that has an amount', () => {
    for (const s of Object.keys(EXPECTED)) expect(steps).toContain(s);
  });

  for (const s of steps) {
    it(s, () => {
      const [half, double] = EXPECTED[s] || [s, s];
      expect(render(s, 0.5)).toBe(half);
      expect(render(s, 2)).toBe(double);
      expect(render(s, 1)).toBe(s);
    });
  }

  it('leaves the utensil, minutes and "half the banana" alone', () => {
    expect(render('יוצקים לכוס ומערבבים בכפית.', 2)).toBe('יוצקים לכוס ומערבבים בכפית.');
    expect(render('משרים 10 דקות', 2)).toBe('משרים 10 דקות');
    expect(render('מקלפים את חצי הבננה.', 2)).toBe('מקלפים את חצי הבננה.');
  });

  it('a bare unit on its own means one', () => {
    expect(render('מוסיפים כף דבש', 2)).toBe('מוסיפים [2 כפות] דבש');
    expect(render('מוסיפים כפית קינמון', 0.5)).toBe('מוסיפים [חצי כפית] קינמון');
  });
});
