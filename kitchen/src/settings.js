import { DEFAULTS } from './config.js';

const KEY = 'kitchen.settings.v1';
const listeners = [];

const isMinutes = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1440;
const isHHMM = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const VALIDATORS = {
  screensaverMin: isMinutes,
  photoMin: isMinutes,
  nightStart: isHHMM,
  nightEnd: isHHMM,
  nightBrightness: (v) => Number.isInteger(v) && v >= 10 && v <= 100 && v % 10 === 0,
  photoOrder: (v) => v === 'shuffle' || v === 'date',
  door: (v) => ['mint', 'sky', 'rose', 'sand'].includes(v),
};

function defaultStorage() {
  try { return window.localStorage; } catch (e) { return null; }
}

export function loadSettings(storage = defaultStorage()) {
  let stored = {};
  try {
    const raw = storage && storage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') stored = parsed;
  } catch (e) { /* corrupt or unavailable storage: use defaults */ }
  const out = {};
  for (const k of Object.keys(DEFAULTS)) {
    out[k] = VALIDATORS[k](stored[k]) ? stored[k] : DEFAULTS[k];
  }
  return out;
}

export function saveSettings(s, storage = defaultStorage()) {
  const clean = {};
  for (const k of Object.keys(DEFAULTS)) clean[k] = VALIDATORS[k](s[k]) ? s[k] : DEFAULTS[k];
  try { if (storage) storage.setItem(KEY, JSON.stringify(clean)); } catch (e) { /* quota or blocked */ }
  for (const fn of listeners.slice()) fn(clean);
}

export function onSettingsChange(fn) {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}
