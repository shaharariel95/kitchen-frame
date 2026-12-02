import { describe, it, expect } from 'vitest';
import { loadSettings, saveSettings } from '../src/settings.js';
import { DEFAULTS } from '../src/config.js';

function memStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

describe('settings', () => {
  it('settings: defaults when empty', () => {
    expect(loadSettings(memStorage())).toEqual(DEFAULTS);
  });

  it('settings: invalid fields fall back', () => {
    const st = memStorage({
      'kitchen.settings.v1': JSON.stringify({ screensaverMin: -1, photoMin: 5, nightStart: '25:00', nightEnd: '07:00' }),
    });
    expect(loadSettings(st)).toMatchObject({
      screensaverMin: DEFAULTS.screensaverMin,
      photoMin: 5,
      nightStart: DEFAULTS.nightStart,
      nightEnd: '07:00',
    });
  });

  it('settings: garbage JSON falls back to defaults', () => {
    expect(loadSettings(memStorage({ 'kitchen.settings.v1': '{nope' }))).toEqual(DEFAULTS);
  });

  it('settings: round trip', () => {
    const st = memStorage();
    const s = { screensaverMin: 30, photoMin: 1, nightStart: '20:00', nightEnd: '05:45' };
    saveSettings(s, st);
    expect(loadSettings(st)).toMatchObject(s);
  });
});
