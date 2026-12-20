'use strict';
// Recipes: reading an AnyList recipe file (.anylistrecipes, what AnyList's "Share recipe" makes) into the same preview shape the editor takes.
//   parseAnyListFile(buffer) -> [ { title, description, servings, prep_min, cook_min, tags, ingredients, steps, source_name, source_url, origin, image_url, course } ] or null
// The file is plain Protocol Buffers data (not compressed): each recipe is a message in field 1; inside it field 2 is the name, 3 a category word ("seafood"), each
// field 7 an ingredient { 1: the whole line as typed, 2: name, 3: amount } and each field 8 a step. Only those fields are read (from one real file) and anything else
// is ignored, so a file with more in it still imports what is understood. The ingredient line is kept AS WRITTEN and goes through the same reader as typed lines
// (src/recipe-parse.js), so the amounts scale to another number of servings like any other recipe. Never throws: unreadable data gives null.
// Covered by test/unit/recipe-anylist.test.js and test/api/recipes-import.test.js.
const { courseOf } = require('./recipe-import');

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_RECIPES = 50;

// Walks the fields of one message: [{ field, wire, value }]; value is a number (varint) or a Buffer (length-delimited). null when the bytes are not a well-formed message.
function fields(buf) {
  const out = [];
  let p = 0;
  const varint = () => {
    let r = 0, mul = 1, b, n = 0;
    do {
      if (p >= buf.length || n++ > 9) throw new Error('varint');
      b = buf[p++]; r += (b & 127) * mul; mul *= 128;
    } while (b & 128);
    return r;
  };
  try {
    while (p < buf.length) {
      const tag = varint(), field = Math.floor(tag / 8), wire = tag % 8;
      if (field < 1) return null;
      if (wire === 0) out.push({ field, wire, value: varint() });
      else if (wire === 2) { const len = varint(); if (p + len > buf.length) return null; out.push({ field, wire, value: buf.subarray(p, p + len) }); p += len; }
      else if (wire === 5) { if (p + 4 > buf.length) return null; p += 4; }
      else if (wire === 1) { if (p + 8 > buf.length) return null; p += 8; }
      else return null;
    }
  } catch { return null; }
  return out;
}

// text of a length-delimited field, or '' when it is not text (control characters other than tab / new line mean "this is a nested message", not words)
function text(v) {
  if (!Buffer.isBuffer(v) || !v.length) return '';
  const s = v.toString('utf8');
  return /[\u0000-\u0008\u000b-\u001f\ufffd]/.test(s) ? '' : s.replace(/\r\n?/g, '\n').trim();
}
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();

function parseRecipe(msg) {
  const f = fields(msg);
  if (!f) return null;
  const title = oneLine(text((f.find((x) => x.field === 2 && x.wire === 2) || {}).value)).slice(0, 120);
  if (!title) return null;
  const ingredients = [], steps = [];
  for (const x of f) {
    if (x.wire !== 2) continue;
    if (x.field === 7) {
      const parts = fields(x.value);
      if (!parts) continue;
      const get = (n) => oneLine(text((parts.find((p) => p.field === n && p.wire === 2) || {}).value));
      const line = get(1) || oneLine([get(3), get(2)].filter(Boolean).join(' '));          // the whole line as typed; else amount + name
      if (line) ingredients.push(line);
    } else if (x.field === 8) {
      const s = text(x.value).replace(/^(?:step\s*)?\d{1,2}\s*[.):]\s+/i, '');
      if (s) steps.push(s);
    }
  }
  if (!ingredients.length && !steps.length) return null;
  const category = oneLine(text((f.find((x) => x.field === 3 && x.wire === 2) || {}).value)).toLowerCase().slice(0, 30);
  return { title, description: '', servings: 4, prep_min: 0, cook_min: 0, tags: category ? [category] : [], ingredients, steps: steps.slice(0, 100),
    source_name: '', source_url: '', origin: 'imported', image_url: '', course: courseOf(category) };
}

function parseAnyListFile(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_BYTES) return null;
  const top = fields(buffer);
  if (!top) return null;
  const recipes = [];
  for (const x of top) {
    if (x.field !== 1 || x.wire !== 2) continue;
    const r = parseRecipe(x.value);
    if (r) recipes.push(r);
    if (recipes.length >= MAX_RECIPES) break;
  }
  return recipes.length ? recipes : null;
}

module.exports = { parseAnyListFile, MAX_BYTES };
