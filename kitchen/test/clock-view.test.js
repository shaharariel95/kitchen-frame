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

describe('clock markup and drift', () => {
  it('hour and minutes in their own spans, the time still reads as one', () => {
    const el = document.createElement('div');
    startClock(el, { ticks, onNewDay() {}, now: at12, forceNight: false }).stop();
    expect(el.querySelector('.hh').textContent).toBe('12');
    expect(el.querySelector('.mi').textContent).toBe('00');
    expect(el.firstChild.textContent).toBe('12:00');
  });
  it('the 1970 clock is a single dash', () => {
    const el = document.createElement('div');
    startClock(el, { ticks, onNewDay() {}, now: () => new Date(1970, 0, 1, 2, 0) }).stop();
    expect(el.firstChild.textContent).toBe('—');
    expect(el.querySelector('.hh')).toBeNull();
  });
  it('the 1970 clock says it is waiting for network time; a set clock shows the date', () => {
    const el = document.createElement('div');
    startClock(el, { ticks, onNewDay() {}, now: () => new Date(1970, 0, 1, 2, 0) }).stop();
    expect(el.querySelector('.date.wait').textContent).toBe('מחכה לשעה מהרשת');
    startClock(el, { ticks, onNewDay() {}, now: at12, forceNight: false }).stop();
    expect(el.querySelector('.date.wait')).toBeNull();
    expect(el.querySelector('.date').textContent).not.toBe('');
  });
  it('drifts at most 40px across and 20px up and down', () => {
    const drift = (r) => {
      startClock(document.createElement('div'), { ticks, onNewDay() {}, now: at12, forceNight: false, random: () => r }).stop();
      return [document.body.style.getPropertyValue('--dx'), document.body.style.getPropertyValue('--dy')];
    };
    expect(drift(0)).toEqual(['-40px', '-20px']);
    expect(drift(0.999999)).toEqual(['40px', '20px']);
  });
});
