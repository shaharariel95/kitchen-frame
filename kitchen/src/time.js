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

// Hebrew calendar date with Hebrew numerals, e.g. "י״א בכסלו". Empty string if unsupported.
const HE_UNITS = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const HE_TENS = ['', 'י', 'כ', 'ל'];
export function hebrewNumeral(n) {
  let s = n === 15 ? 'טו' : n === 16 ? 'טז' : HE_TENS[Math.floor(n / 10)] + HE_UNITS[n % 10];
  return s.length > 1 ? `${s.slice(0, -1)}״${s.slice(-1)}` : `${s}׳`;
}
export function formatHebrewCalendar(date) {
  try {
    const parts = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long' }).formatToParts(date);
    const day = Number((parts.find((p) => p.type === 'day') || {}).value);
    const month = (parts.find((p) => p.type === 'month') || {}).value;
    return day && month ? `${hebrewNumeral(day)} ${month.startsWith('ב') ? month : `ב${month}`}` : '';
  } catch (e) { return ''; }
}
