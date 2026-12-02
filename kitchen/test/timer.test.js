// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { startTimer, doneText, formatLeft } from '../src/ui/timer-view.js';
import { openSteps } from '../src/ui/steps-view.js';

let magnet, overlay, clock, onAlarm, beeps;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<button id="timer"></button><div id="overlay" hidden></div>';
  magnet = document.getElementById('timer');
  overlay = document.getElementById('overlay');
  clock = 0;
  onAlarm = vi.fn();
  beeps = 0;
  // A stand-in AudioContext so the beeping can be counted.
  window.AudioContext = class {
    constructor() { this.currentTime = 0; this.destination = {}; }
    resume() {}
    createOscillator() { beeps += 1; return { frequency: {}, connect: (g) => g, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => ({}) }; }
  };
});
afterEach(() => { vi.useRealTimers(); delete window.AudioContext; });

const advance = async (ms) => { clock += ms; await vi.advanceTimersByTimeAsync(ms); };
const make = () => startTimer(magnet, overlay, { onAlarm, now: () => clock });

describe('timers', () => {
  it('names the alarm for each timer', () => {
    expect(doneText('שייק')).toBe('השייק מוכן!');
    expect(doneText('בקבוק')).toBe('הבקבוק מוכן!');
    expect(doneText('ביצים')).toBe('הביצים מוכנות!');
    expect(doneText('אחר')).toBe('הזמן נגמר!');
    expect(formatLeft(61000)).toBe('1:01');
  });

  it('picks a name then minutes from the magnet', () => {
    make();
    magnet.click();
    [...overlay.querySelectorAll('.name')].find((b) => b.textContent === 'ביצים').click();
    overlay.querySelector('.preset[data-min="5"]').click();
    expect(overlay.hidden).toBe(true);
    expect(magnet.classList.contains('running')).toBe(true);
    expect(magnet.dataset.label).toBe('ביצים');
    expect(magnet.textContent).toBe('5:00');
  });

  it('two at once: the magnet shows the one ending first and a 2; the alarm names it; the other keeps going', async () => {
    const t = make();
    t.start(10, 'בקבוק');
    t.start(3, 'שייק');
    expect(t.start(1, 'אחר')).toBe(false); // no third
    expect(magnet.dataset.label).toBe('שייק');
    expect(magnet.textContent).toBe('3:002');
    expect(magnet.querySelector('.count').textContent).toBe('2');

    await advance(3 * 60 * 1000);
    expect(onAlarm).toHaveBeenCalledTimes(1);
    expect(overlay.hidden).toBe(false);
    expect(overlay.textContent).toContain('השייק מוכן!');
    expect(magnet.classList.contains('running')).toBe(true);
    expect(magnet.dataset.label).toBe('בקבוק');
    expect(magnet.textContent).toBe('7:00');

    overlay.querySelector('.stop').click();
    expect(overlay.hidden).toBe(true);
    const before = beeps;
    await advance(5000);
    expect(beeps).toBe(before); // stopped

    await advance(7 * 60 * 1000);
    expect(overlay.textContent).toContain('הבקבוק מוכן!');
    expect(magnet.classList.contains('running')).toBe(false);
  });

  it('beeps until stopped, but never longer than 2 minutes', async () => {
    const t = make();
    t.start(1, 'אחר');
    await advance(60 * 1000);
    expect(beeps).toBeGreaterThan(0);
    await advance(2 * 60 * 1000);
    const after = beeps;
    await advance(30 * 1000);
    expect(beeps).toBe(after);
    expect(overlay.querySelector('.stop')).not.toBeNull(); // the card stays until tapped
  });

  it('cancels one of two from the running card and can add another', () => {
    const t = make();
    t.start(10, 'בקבוק');
    t.start(3, 'שייק');
    magnet.click();
    expect(overlay.querySelectorAll('.timer-row')).toHaveLength(2);
    expect(overlay.querySelector('.add')).toBeNull();
    overlay.querySelector('.cancel').click(); // the first row is the one ending first
    expect(magnet.dataset.label).toBe('בקבוק');
    expect(overlay.querySelectorAll('.timer-row')).toHaveLength(1);
    overlay.querySelector('.add').click();
    expect(overlay.querySelector('.timer-names')).not.toBeNull();
  });

  it('a recipe step starts a named timer and keeps the step open; with two running it says so', () => {
    const t = make();
    openSteps(overlay, { title: 'שייק בננה', steps: ['משרים 10 דקות'] });
    overlay.querySelector('.timer-go').click();
    expect(magnet.dataset.label).toBe('שייק');
    expect(overlay.querySelector('.steps-text')).not.toBeNull();
    expect(overlay.querySelector('.timer-go').textContent).toBe('הטיימר רץ');
    t.start(2, 'ביצים');
    openSteps(overlay, { title: 'פודינג', steps: ['משרים 10 דקות'] });
    overlay.querySelector('.timer-go').click();
    expect(overlay.querySelector('.timer-go').textContent).toBe('כבר רצים שני טיימרים');
  });
});
