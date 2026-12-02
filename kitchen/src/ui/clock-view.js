import { isClockValid, isNight, formatClock, formatHebrewDate } from '../time.js';
import { loadSettings } from '../settings.js';

// Clock + date, night class, morning tick reset, and a once-a-day reload at 03:00.
// The 1970 clock before network time shows "—" and changes nothing else.
export function startClock(el, { ticks, onNewDay, now = () => new Date(), forceNight = null, uptimeMs = () => performance.now(), canReload = () => true }) {
  let shown = '';
  function tick() {
    const d = now();
    const valid = isClockValid(d);
    const text = valid ? `${formatClock(d)}|${formatHebrewDate(d)}` : '—|';
    if (text !== shown) {
      shown = text;
      const [t, date] = text.split('|');
      el.innerHTML = `${t}<span class="date">${date}</span>`;
      // Small drift each minute for the night screensaver clock (avoids burn-in).
      el.style.setProperty('--dx', `${Math.round(Math.random() * 160 - 80)}px`);
      el.style.setProperty('--dy', `${Math.round(Math.random() * 120 - 60)}px`);
    }
    if (!valid) return;
    const s = loadSettings();
    document.body.classList.toggle('night', forceNight === null ? isNight(d, s.nightStart, s.nightEnd) : forceNight);
    if (ticks.resetIfNewDay(d)) onNewDay();
    // Clear slow leaks once a day; the uptime guard stops a reload loop within that minute.
    if (d.getHours() === 3 && d.getMinutes() < 30 && uptimeMs() > 60 * 60 * 1000 && canReload()) location.reload();
  }
  tick();
  const id = setInterval(tick, 1000);
  return { stop: () => clearInterval(id), tick };
}
