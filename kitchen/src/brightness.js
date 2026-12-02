// Backlight level for the kiosk (/api/screen?brightness=N, 0–255; 255 = the system brightness).
// At night the screen dims to the night setting, except while the night light is on or after
// someone woke it from the blackout (until the screensaver comes back).
export const FULL = 255;

export function brightnessFor({ night, nightLight, woke, level }) {
  return night && !nightLight && !woke ? level : FULL;
}

// Sends a level only when it changes; a failed request is retried on the next update.
export function createBrightness(send) {
  let last = null;
  return {
    update(level) {
      if (level === last) return;
      last = level;
      Promise.resolve().then(() => send(level)).catch(() => { if (last === level) last = null; });
    },
  };
}
