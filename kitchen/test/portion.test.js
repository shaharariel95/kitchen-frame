import { describe, it, expect } from 'vitest';
import { scaleAmount } from '../src/recipes.js';

describe('scaleAmount', () => {
  const cases = [
    // amount, ×½, ×2
    ['1', 'חצי', '2'],
    ['2', '1', '4'],
    ['1 קטן', 'חצי קטן', '2 קטן'],
    ['כפית', 'חצי כפית', '2 כפיות'],
    ['חצי כפית', 'רבע כפית', 'כפית'],
    ['חצי כוס', 'רבע כוס', 'כוס'],
    ['חצי', 'רבע', '1'],
    ['רבע', 'רבע ×½', 'חצי'],
    ['רבע כוס', '2 כפות', 'חצי כוס'], // ⅛ כוס said in spoons
    ['כף', 'כפית וחצי', '2 כפות'], // ½ כף said in teaspoons
    ['3 כפות', 'כף וחצי', '6 כפות'],
    ['קורט', 'קורט', 'קורט'],
  ];
  for (const [amount, half, double] of cases) {
    it(`${amount}: ×½ → ${half}, ×2 → ${double}`, () => {
      expect(scaleAmount(amount, 0.5)).toBe(half);
      expect(scaleAmount(amount, 2)).toBe(double);
      expect(scaleAmount(amount, 1)).toBe(amount);
    });
  }

  it('says halves the natural way and marks what it cannot read', () => {
    expect(scaleAmount('3 כוסות', 0.5)).toBe('כוס וחצי');
    expect(scaleAmount('5 כפות', 0.5)).toBe('2 כפות וחצי');
    expect(scaleAmount('3', 0.5)).toBe('1 וחצי');
    expect(scaleAmount('לפי הטעם', 2)).toBe('לפי הטעם ×2');
    expect(scaleAmount('100 גרם', 2)).toBe('200 גרם');
  });
});
