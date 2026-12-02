// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { startClock } from '../src/ui/clock-view.js';

const ticks = { resetIfNewDay: () => false };
const at22 = () => new Date(2026, 11, 2, 22, 0);
const at12 = () => new Date(2026, 11, 2, 12, 0);

describe('clock night switch', () => {
  it('follows the night window unless ?night forces it', () => {
    const el = document.createElement('div');
    const run = (now, forceNight) => { const c = startClock(el, { ticks, onNewDay() {}, now, forceNight }); c.stop(); return document.body.classList.contains('night'); };
    expect(run(at22, null)).toBe(true);
    expect(run(at12, null)).toBe(false);
    expect(run(at22, false)).toBe(false);
    expect(run(at12, true)).toBe(true);
  });
});
