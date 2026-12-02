// Holidays on fixed Hebrew dates, from the Hebrew calendar in Intl (ca-hebrew). Month names are the
// ICU English ones, which are stable ("Adar" in a plain year, "Adar II" in a leap year).
const HEBREW = new Intl.DateTimeFormat('en-u-ca-hebrew', { month: 'long', day: 'numeric' });

const HOLIDAYS = [
  { name: 'ראש השנה', month: ['Tishri'], day: 1 },
  { name: 'יום כיפור', month: ['Tishri'], day: 10 },
  { name: 'סוכות', month: ['Tishri'], day: 15 },
  { name: 'חנוכה', month: ['Kislev'], day: 25 },
  { name: 'ט״ו בשבט', month: ['Shevat'], day: 15 },
  { name: 'פורים', month: ['Adar', 'Adar II'], day: 14 },
  { name: 'פסח', month: ['Nisan'], day: 15 },
  { name: 'שבועות', month: ['Sivan'], day: 6 },
];

const CANDLES = ['הראשון', 'השני', 'השלישי', 'הרביעי', 'החמישי', 'השישי', 'השביעי', 'השמיני'];

// { month, day } of the Hebrew date for the civil day of `date` (taken at noon), or null.
export function hebrewDay(date) {
  try {
    const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    const parts = HEBREW.formatToParts(noon);
    const month = (parts.find((p) => p.type === 'month') || {}).value;
    const day = Number((parts.find((p) => p.type === 'day') || {}).value);
    return month && day ? { month, day } : null;
  } catch (e) { return null; }
}

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const holidayOn = (date) => {
  const h = hebrewDay(date);
  return h ? HOLIDAYS.find((x) => x.day === h.day && x.month.includes(h.month)) || null : null;
};

// The sticky's holiday line for `now`, or ''. `sunset` is today's sunset (a Date) or null; without
// it the Hebrew day turns at 17:00.
//  - during Hanukkah: "הנר הרביעי של חנוכה" (the candle lit this evening, from sunset on)
//  - the evening the first candle is lit: "הערב הנר הראשון של חנוכה"
//  - on a holiday: "היום פסח"; the day before: "מחר פסח"; up to 7 days ahead: "עוד 3 ימים לפסח"
export function holidayNote(now, sunset = null) {
  const turn = sunset instanceof Date && !Number.isNaN(sunset.getTime())
    ? sunset : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 17);
  const evening = now >= turn;
  // Hanukkah: the candle that is (or was last) lit. After sunset that is tomorrow's Hebrew day.
  const lit = evening ? addDays(now, 1) : now;
  for (let i = 0; i < 8; i++) {
    const h = hebrewDay(addDays(lit, -i));
    if (h && h.month === 'Kislev' && h.day === 25) return `הנר ${CANDLES[i]} של חנוכה`;
  }
  for (let k = 0; k <= 7; k++) {
    const hol = holidayOn(addDays(now, k));
    if (!hol) continue;
    if (k === 0) return `היום ${hol.name}`;
    if (k === 1) return hol.name === 'חנוכה' ? 'הערב הנר הראשון של חנוכה' : `מחר ${hol.name}`;
    return `עוד ${k === 2 ? 'יומיים' : `${k} ימים`} ל${hol.name}`;
  }
  return '';
}
