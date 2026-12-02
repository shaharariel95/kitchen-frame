import { it, expect } from 'vitest';
import { createIdle } from '../src/idle.js';

it('sleeps after the delay; the waking touch is swallowed, the next one is not', () => {
  let t = 0;
  const log = [];
  const idle = createIdle({ delayMs: 1000, onSleep: () => log.push('sleep'), onWake: () => log.push('wake'), now: () => t });
  t = 999; idle.tick(); expect(log).toEqual([]);
  t = 1000; idle.tick(); expect(log).toEqual(['sleep']);
  expect(idle.touch()).toBe(true);
  expect(log).toEqual(['sleep', 'wake']);
  expect(idle.touch()).toBe(false);
  idle.setDelay(500); t = 1400; idle.tick(); expect(log.length).toBe(2);
  t = 1500; idle.tick(); expect(log).toEqual(['sleep', 'wake', 'sleep']);
});
