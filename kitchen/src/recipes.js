import recipes from './recipes.json';

export default recipes;

const MAX_TITLE = 20;
const MIN_STEPS = 3;
const MAX_STEPS = 6;
const COUNT = 6;

const isText = (v) => typeof v === 'string' && v.trim() !== '';

// Returns a list of problems (empty = OK).
export function validateRecipes(list) {
  const problems = [];
  if (!Array.isArray(list)) return ['recipes is not a list'];
  if (list.length !== COUNT) problems.push(`expected ${COUNT} recipes, got ${list.length}`);
  const ids = new Set();
  list.forEach((r, i) => {
    const at = `recipe ${i}`;
    if (!r || typeof r !== 'object') { problems.push(`${at}: not an object`); return; }
    if (!isText(r.id)) problems.push(`${at}: missing id`);
    else if (ids.has(r.id)) problems.push(`${at}: duplicate id ${r.id}`);
    else ids.add(r.id);
    if (!isText(r.title) || r.title.length > MAX_TITLE) problems.push(`${at}: title missing or longer than ${MAX_TITLE}`);
    if (!Array.isArray(r.ingredients) || r.ingredients.length === 0) problems.push(`${at}: no ingredients`);
    else if (r.ingredients.length > COUNT) problems.push(`${at}: more than ${COUNT} ingredients`);
    else if (!r.ingredients.every((g) => g && isText(g.name) && isText(g.amount))) problems.push(`${at}: ingredient needs name and amount`);
    if (!Array.isArray(r.steps) || r.steps.length < MIN_STEPS || r.steps.length > MAX_STEPS) problems.push(`${at}: needs ${MIN_STEPS} to ${MAX_STEPS} steps`);
    else if (!r.steps.every(isText)) problems.push(`${at}: empty step`);
  });
  return problems;
}

// ---------- portion size ----------
// Amounts are free Hebrew text ("חצי כוס", "3 כפות", "1 קטן"). scaleAmount multiplies the ones it
// understands and writes the result the way people say it; anything else gets a "×2" / "×½" mark.
const UNITS = { 'כפית': 'כפיות', 'כף': 'כפות', 'כוס': 'כוסות' };
const SINGULAR = { 'כפיות': 'כפית', 'כפות': 'כף', 'כוסות': 'כוס' };
const WORDS = { 'חצי': 0.5, 'רבע': 0.25 };
const factorMark = (f) => (f === 0.5 ? '×½' : `×${f}`);

function parseAmount(text) {
  const words = text.trim().split(/\s+/);
  let qty = null;
  if (/^\d+(\.\d+)?$/.test(words[0])) qty = Number(words.shift());
  else if (WORDS[words[0]] !== undefined) qty = WORDS[words.shift()];
  let unit = null;
  if (words.length && (UNITS[words[0]] || SINGULAR[words[0]])) {
    unit = SINGULAR[words[0]] || words[0];
    words.shift();
  }
  if (qty === null && unit === null) return null;
  return { qty: qty === null ? 1 : qty, unit, rest: words.join(' ') };
}

// "חצי כפית", "כף וחצי", "2 כפות", "1", "חצי"; null when there is no natural way to say it.
function sayAmount(q, unit) {
  const whole = Math.floor(q);
  const half = q - whole === 0.5;
  if (q !== whole && !half && q !== 0.25 && !(q === 0.125 && unit === 'כוס')) return null;
  if (unit) {
    // Below half a cup or a spoon, say it in the smaller unit: ⅛ כוס = 2 כפות, ½ כף = כפית וחצי.
    if (unit === 'כוס' && q === 0.125) return '2 כפות';
    if (unit === 'כף' && q === 0.5) return 'כפית וחצי';
    if (q === 0.25) return `רבע ${unit}`;
    if (q === 0.5) return `חצי ${unit}`;
    if (q === 1) return unit;
    if (q === 1.5) return `${unit} וחצי`;
    return `${whole} ${UNITS[unit]}${half ? ' וחצי' : ''}`;
  }
  if (q === 0.25) return 'רבע';
  if (q === 0.5) return 'חצי';
  return `${whole}${half ? ' וחצי' : ''}`;
}

export function scaleAmount(amount, factor) {
  if (factor === 1 || /קורט/.test(amount)) return amount;
  const p = parseAmount(amount);
  const said = p && sayAmount(p.qty * factor, p.unit);
  if (!said) return `${amount} ${factorMark(factor)}`;
  return p.rest ? `${said} ${p.rest}` : said;
}

// Amounts inside step text ("מוסיפים חצי כוס מים"): a number or חצי/רבע before a unit, or a bare
// unit word on its own. A unit with a prefix letter ("בכפית" = with a spoon) is a utensil and stays.
const STEP_AMOUNT = /(?<![א-ת\w])(?:(?:\d+(?:\.\d+)?|חצי|רבע)\s+)?(?:כפיות|כפית|כפות|כף|כוסות|כוס)(?![א-ת\w])/g;

// The step split into parts; `scaled` parts are amounts rewritten for the portion.
export function scaleStep(text, factor) {
  if (factor === 1) return [{ text, scaled: false }];
  const parts = [];
  let at = 0;
  for (const m of text.matchAll(STEP_AMOUNT)) {
    if (m.index > at) parts.push({ text: text.slice(at, m.index), scaled: false });
    parts.push({ text: scaleAmount(m[0], factor), scaled: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), scaled: false });
  return parts;
}
