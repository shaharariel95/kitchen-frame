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

// How long ago, in plain Hebrew: "היום", "לפני 3 ימים", "לפני חודשיים", "לפני שנה".
export function relAge(then, now) {
  const days = Math.floor((now - then) / 86400000);
  if (days < 1) return 'היום';
  if (days === 1) return 'אתמול';
  if (days < 30) return `לפני ${days} ימים`;
  const months = Math.floor(days / 30.44);
  if (months < 12) return months === 1 ? 'לפני חודש' : months === 2 ? 'לפני חודשיים' : `לפני ${months} חודשים`;
  return yearsAgo(Math.floor(days / 365.25));
}

// Whole calendar months from `birth` to `at` (both Dates). The last day of a short month counts as
// the full month for a birthday on the 29th–31st.
function fullMonths(birth, at) {
  let m = (at.getFullYear() - birth.getFullYear()) * 12 + at.getMonth() - birth.getMonth();
  const lastDay = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
  if (at.getDate() < birth.getDate() && at.getDate() < lastDay) m -= 1;
  return m;
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// "בגיל 4 חודשים", "בגיל שנה וחודשיים", "בגיל שבועיים"... for a photo taken at `at`; "ביום הלידה" on
// the day itself; '' before it.
export function ageText(birth, at) {
  const b = new Date(birth.getFullYear(), birth.getMonth(), birth.getDate());
  if (at < b) return '';
  if (sameDay(b, at)) return 'ביום הלידה';
  const months = fullMonths(b, at);
  if (months < 1) {
    const days = Math.floor((new Date(at.getFullYear(), at.getMonth(), at.getDate()) - b) / 86400000 + 0.5);
    if (days < 7) return days === 1 ? 'בגיל יום' : days === 2 ? 'בגיל יומיים' : `בגיל ${days} ימים`;
    const w = Math.floor(days / 7);
    return w === 1 ? 'בגיל שבוע' : w === 2 ? 'בגיל שבועיים' : `בגיל ${w} שבועות`;
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  const mText = m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  if (y === 0) return `בגיל ${mText}`;
  const yText = y === 1 ? 'שנה' : y === 2 ? 'שנתיים' : `${y} שנים`;
  if (m === 0) return `בגיל ${yText}`;
  return `בגיל ${yText} ו${m > 2 ? '־' : ''}${mText}`;
}

// On her birthday: how old she turns today (1, 2, ...); otherwise 0.
export function birthdayToday(birth, now) {
  if (now.getMonth() !== birth.getMonth() || now.getDate() !== birth.getDate()) return 0;
  return Math.max(0, now.getFullYear() - birth.getFullYear());
}

export const yearsAgo = (n) => (n === 1 ? 'לפני שנה' : n === 2 ? 'לפני שנתיים' : `לפני ${n} שנים`);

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
