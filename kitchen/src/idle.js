// Screensaver timing. Call touch(event) for every touch/pointer start and tick() every second.
// touch() returns true when the touch only woke the screensaver: the caller then swallows it,
// so a waking tap never ticks an ingredient or flips a photo.
export function createIdle({ delayMs, onSleep, onWake, now = () => Date.now() }) {
  let last = now();
  let asleep = false;
  return {
    touch() {
      last = now();
      if (!asleep) return false;
      asleep = false;
      onWake();
      return true;
    },
    tick() {
      if (!asleep && now() - last >= delayMs) {
        asleep = true;
        onSleep();
      }
    },
    setDelay(ms) { delayMs = ms; this.tick(); },
    wake() { last = now(); if (asleep) { asleep = false; onWake(); } },
    sleepNow() { if (!asleep) { asleep = true; onSleep(); } },
    isAsleep: () => asleep,
  };
}
