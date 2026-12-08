// What stops the forecast from arriving, from the kiosk's /api/status: the first broken link of
// Wi-Fi, internet and the weather service, shown only while the forecast is stale or missing.
import { isClockValid } from './time.js';

export const PROBLEM_GRACE_MS = 2 * 60 * 1000;
const WIFI = ['off', 'disconnected', 'connected'];

// The kiosk's status, or null (an older kiosk without /api/status, or the request failed).
export async function fetchStatus({ fetch }) {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) {
      return null;
    }
    const body = await res.json();
    if (!body || !WIFI.includes(body.wifi) || typeof body.internet !== 'boolean') {
      return null;
    }
    return body;
  } catch {
    return null;
  }
}

// 'wifi', 'internet', 'weather' or null.
export function brokenLink(status, fresh) {
  if (fresh || !status) {
    return null;
  }
  if (status.wifi !== 'connected') {
    return 'wifi';
  }
  if (!status.internet) {
    return 'internet';
  }
  return 'weather';
}

// "דקה", "20 דקות", "שעה", "שעתיים", "3 שעות".
export function sinceText(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) {
    return min === 1 ? 'דקה' : `${min} דקות`;
  }
  const hours = Math.round(min / 60);
  if (hours === 1) {
    return 'שעה';
  }
  return hours === 2 ? 'שעתיים' : `${hours} שעות`;
}

// { icon, big, small } once the problem has lasted PROBLEM_GRACE_MS, else null. `fetchedAt` is
// when the forecast on screen was fetched (null without one); `now` is the wall clock.
export function problemNote({ status, fresh, lastedMs, fetchedAt, now }) {
  const link = brokenLink(status, fresh);
  if (!link || lastedMs < PROBLEM_GRACE_MS) {
    return null;
  }
  if (link === 'wifi') {
    return { icon: 'wifi', big: 'אין Wi-Fi', small: status.wifi === 'off' ? 'הוויי-פיי כבוי' : 'מנסה להתחבר שוב' };
  }
  const age = fetchedAt && isClockValid(now) ? now.getTime() - fetchedAt : -1;
  const small = age >= 0 ? `התחזית מלפני ${sinceText(age)}` : '';
  if (link === 'internet') {
    return { icon: 'net', big: 'אין אינטרנט', small };
  }
  return { icon: 'cloud', big: 'אין חיבור לשירות מזג האוויר', small };
}
