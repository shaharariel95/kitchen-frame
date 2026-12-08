import { isClockValid, isNight, formatClock, formatHebrewDate } from '../time.js';
import { loadSettings } from '../settings.js';

// Clock + date, night class, morning tick reset, and a once-a-day reload at 03:00.
// The 1970 clock before network time shows "—" with a waiting line under it, and changes nothing else.
export function startClock(el, { ticks, onNewDay, now = () => new Date(), forceNight = null, uptimeMs = () => performance.now(), canReload = () => true, random = Math.random }) {
  let shown = '';
  function tick() {
    const d = now();
    const valid = isClockValid(d);
    const text = valid ? `${formatClock(d)}|${formatHebrewDate(d)}` : '—|מחכה לשעה מהרשת';
    if (text !== shown) {
      shown = text;
      const [t, date] = text.split('|');
      const [hh, mm] = t.split(':');
      const hm = mm === undefined ? t : `<span class="hh">${hh}</span><span class="sep">:</span><span class="mi">${mm}</span>`;
      el.innerHTML = `<span class="hm">${hm}</span><span class="date${valid ? '' : ' wait'}">${date}</span>`;
      // Small drift each minute for the night screensaver clock and its weather (avoids burn-in).
      document.body.style.setProperty('--dx', `${Math.round(random() * 80 - 40)}px`);
      document.body.style.setProperty('--dy', `${Math.round(random() * 40 - 20)}px`);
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
