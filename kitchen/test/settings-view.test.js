// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { stepTime, startSettings } from '../src/ui/settings-view.js';
import { DEFAULTS } from '../src/config.js';

describe('settings view', () => {
  it('stepper wraps 23:45 -> 00:00 and back', () => {
    expect(stepTime('23:45', 1)).toBe('00:00');
    expect(stepTime('00:00', -1)).toBe('23:45');
  });

  it('save passes the edited values; cancel saves nothing; gear ignored while an overlay is open', () => {
    document.body.innerHTML = '<button id="g"></button><div id="o" hidden></div>';
    const g = document.getElementById('g');
    const o = document.getElementById('o');
    const saved = [];
    startSettings(g, o, { load: () => ({ ...DEFAULTS }), save: (s) => saved.push(s) });

    g.click();
    o.querySelector('[data-key="screensaverMin"] .plus').click(); // 15 -> 30
    o.querySelector('[data-key="nightStart"] .minus').click(); // 18:30 -> 18:15
    o.querySelector('[data-key="nightEnd"] .plus').click(); // 06:30 -> 06:45
    o.querySelector('[data-key="photoOrder"] [data-v="date"]').click();
    o.querySelector('[data-key="door"] [data-v="rose"]').click();
    expect(o.querySelector('.swatch.on').dataset.v).toBe('rose');
    expect(o.querySelector('.seg .on').textContent).toBe('מהחדשה');
    // night start and end share one row
    expect(o.querySelector('[data-key="nightStart"]').parentNode).toBe(o.querySelector('[data-key="nightEnd"]').parentNode);
    o.querySelector('.save').click();
    expect(saved).toEqual([{ ...DEFAULTS, screensaverMin: 30, nightStart: '18:15', nightEnd: '06:45', photoOrder: 'date', door: 'rose' }]);
    expect(o.hidden).toBe(true);

    g.click();
    o.querySelector('.cancel').click();
    expect(saved.length).toBe(1);

    o.hidden = false; o.innerHTML = '<div class="steps-card">steps</div>';
    g.click();
    expect(o.textContent).toBe('steps');
  });

  it('equal night start and end says the night mode is off, and a step brings "עד" back', () => {
    document.body.innerHTML = '<button id="g"></button><div id="o" hidden></div>';
    const o = document.getElementById('o');
    startSettings(document.getElementById('g'), o, { load: () => ({ ...DEFAULTS, nightStart: '23:00', nightEnd: '23:00' }), save() {} });
    document.getElementById('g').click();
    expect(o.querySelector('.settings-and').textContent).toBe('כבוי');
    o.querySelector('[data-key="nightEnd"] .plus').click();
    expect(o.querySelector('.settings-and').textContent).toBe('עד');
  });
});
