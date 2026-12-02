import { isClockValid, serviceDay } from './time.js';

const KEY = 'kitchen.ticks.v1';

function defaultStorage() {
  try { return window.localStorage; } catch (e) { return null; }
}

const read = (v) => (typeof v === 'function' ? v() : v);

// Ingredient ticks for the current service day (the day rolls over at nightEnd).
// `now` and `nightEnd` may be values or functions returning the current value.
export function createTicks({ storage = defaultStorage(), now = () => new Date(), nightEnd = '06:30' } = {}) {
  let state = { day: null, ticked: {} };
  try {
    const parsed = JSON.parse((storage && storage.getItem(KEY)) || 'null');
    if (parsed && typeof parsed === 'object' && parsed.ticked && typeof parsed.ticked === 'object') {
      state = { day: typeof parsed.day === 'string' ? parsed.day : null, ticked: parsed.ticked };
    }
  } catch (e) { /* corrupt or unavailable storage: start empty */ }

  const save = () => {
    try { if (storage) storage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  };

  function today(at) {
    const d = at || read(now);
    return isClockValid(d) ? serviceDay(d, read(nightEnd)) : null;
  }

  function resetIfNewDay(at) {
    const day = today(at);
    if (!day) return false; // clock not trustworthy: never clear
    if (state.day === null) {
      state.day = day;
      save();
    } else if (day > state.day) {
      state = { day, ticked: {} };
      save();
      return true;
    }
    return false;
  }

  const list = (id) => (Array.isArray(state.ticked[id]) ? state.ticked[id] : []);

  return {
    isTicked: (id, index) => list(id).includes(index),
    toggle(id, index) {
      resetIfNewDay();
      const cur = list(id);
      state.ticked[id] = cur.includes(index) ? cur.filter((i) => i !== index) : [...cur, index];
      save();
    },
    resetIfNewDay,
  };
}
