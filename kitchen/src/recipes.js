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
