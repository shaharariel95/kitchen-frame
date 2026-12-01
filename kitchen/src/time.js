const pad = (n) => String(n).padStart(2, '0');

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function isClockValid(date) {
  return date.getFullYear() >= 2024;
}

export function isNight(date, start, end) {
  const now = date.getHours() * 60 + date.getMinutes();
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === e) return false;
  return s < e ? now >= s && now < e : now >= s || now < e;
}

export function formatClock(date) {
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

const hebrewDate = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

export function formatHebrewDate(date) {
  return hebrewDate.format(date);
}

export function serviceDay(date, nightEnd) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (date.getHours() * 60 + date.getMinutes() < toMinutes(nightEnd)) d.setDate(d.getDate() - 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
