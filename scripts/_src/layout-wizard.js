'use strict';
// New layout wizard, server side: turns "these widgets, as Cards or Freeform" into the actual placed widgets for both screen shapes.
//   POST /api/layout-wizard/plan   { style: 'cards' | 'freeform', widgets: ['daycard', 'weatherCurrent', ...] }
//     -> { landscape: [widget...], portrait: [widget...], skipped: [type...] }
// It only plans: it writes nothing. The control app then makes the layout with the ordinary routes (POST /api/displays, PUT /api/layouts/:orientation, POST /api/displays/:id/theme),
// so every limit and rule those have still applies. A widget gets the size it is usually wanted at, packed onto the same fixed grid Cards uses (a Freeform layout is simply the
// same tidy placement without the card look, ready to be moved around). A widget that no longer fits on a screen is left out and reported instead of being put on top of another.
// Covered by test/api/layout-wizard.test.js.
const path = require('path');
const CG = require(path.join(__dirname, '..', 'public', 'js', 'shared', 'card-grid.js'));
const looks = require('./agent-looks.js');
const { tallText } = require(path.join(__dirname, '..', 'templates.js'));
const { WIDGETS, cardsToWidgets, MAX_CARDS } = looks;

// Lists and calendars of a tall Freeform layout start with the larger writing of the ready-made tall layouts (Cards size their own writing)
const TALL_LISTS = { minical: 'calFontPx', upcoming: 'upFontPx', agenda: 'agFontPx', today: 'tdFontPx', todo: 'todoFontPx', chorechart: 'choreFontPx', shoppinglist: 'shoppingFontPx', mealplan: 'mpFontPx', news: 'newsFontPx', date: 'dateFontPx', datetime: 'dtFontPx', weather: 'wxContentScale', weatherCurrent: 'wxContentScale' };
const largerWriting = (ws) => ws.map((w) => { const f = TALL_LISTS[w.type]; return f && w.w >= (w.type === 'weatherCurrent' ? 30 : 40) ? tallText([{ ...w, [f]: undefined }])[0] : w; });

class PlanError extends Error {}
const SIZE = { landscape: [1920, 1080], portrait: [1080, 1920] };

// Where each widget goes on one screen shape: biggest first, each in the first free place, made a little smaller when the space is nearly gone.
function pack(types, orientation) {
  const g = CG.grid(...SIZE[orientation]);
  const used = Array.from({ length: g.rows }, () => new Array(g.cols).fill(false));
  const fits = (c, r, cs, rs) => { for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) if (used[y][x]) return false; return true; };
  const order = types.map((type, i) => ({ type, i })).sort((a, b) => (WIDGETS[b.type].size[0] * WIDGETS[b.type].size[1]) - (WIDGETS[a.type].size[0] * WIDGETS[a.type].size[1]) || a.i - b.i);
  const placed = [], skipped = [];
  for (const { type, i } of order) {
    const want = [Math.min(WIDGETS[type].size[0], g.cols), Math.min(WIDGETS[type].size[1], g.rows)];
    const sizes = [];
    for (let cs = want[0]; cs >= 1; cs--) for (let rs = want[1]; rs >= 1; rs--) if (cs * rs >= Math.max(2, want[0] * want[1] * 0.35) || (cs === want[0] && rs === want[1])) sizes.push([cs, rs]);
    sizes.sort((a, b) => (b[0] * b[1] - a[0] * a[1]) || (Math.abs(a[0] / a[1] - want[0] / want[1]) - Math.abs(b[0] / b[1] - want[0] / want[1])));
    let spot = null;
    for (const [cs, rs] of sizes) {
      for (let r = 0; r + rs <= g.rows && !spot; r++) for (let c = 0; c + cs <= g.cols && !spot; c++) if (fits(c, r, cs, rs)) spot = { c, r, cs, rs };
      if (spot) break;
    }
    if (!spot) { skipped.push(type); continue; }
    for (let y = spot.r; y < spot.r + spot.rs; y++) for (let x = spot.c; x < spot.c + spot.cs; x++) used[y][x] = true;
    placed.push({ type, i, col: spot.c, row: spot.r, cols: spot.cs, rows: spot.rs });
  }
  return { placed: placed.sort((a, b) => a.i - b.i), skipped };
}

function plan(types, style) {
  const out = { skipped: [] };
  for (const o of ['landscape', 'portrait']) {
    const { placed, skipped } = pack(types, o);
    if (!placed.length) throw new PlanError('None of those widgets fit. Pick fewer.');
    let widgets = cardsToWidgets(PlanError, placed.map((p) => ({ type: p.type, col: p.col, row: p.row, cols: p.cols, rows: p.rows, look: 'light' })), o);
    widgets = widgets.map((w, k) => { w.id = 'w' + (k + 1); if (style !== 'cards') { delete w.card; delete w.cardTint; } else w.cardSet = 'pastel'; return w; });
    out[o] = style !== 'cards' && o === 'portrait' ? largerWriting(widgets) : widgets;
    for (const s of skipped) if (!out.skipped.includes(s)) out.skipped.push(s);
  }
  return out;
}

module.exports = function registerLayoutWizard({ app }) {
  app.post('/api/layout-wizard/plan', (req, res) => {
    const b = req.body || {};
    const style = b.style === 'cards' ? 'cards' : 'freeform';
    const types = Array.isArray(b.widgets) ? b.widgets.filter((t) => typeof t === 'string') : [];
    if (!types.length) return res.status(400).json({ error: 'Pick at least one widget.' });
    if (types.length > MAX_CARDS) return res.status(400).json({ error: `Pick at most ${MAX_CARDS} widgets for one layout. You can add more in the editor afterwards.` });
    const bad = types.find((t) => !WIDGETS[t] || WIDGETS[t].noCard);
    if (bad) return res.status(400).json({ error: 'That widget cannot be placed here.' });
    try { res.json(plan([...new Set(types)], style)); } catch (e) { if (e instanceof PlanError) return res.status(400).json({ error: e.message }); throw e; }
  });
  return { plan };
};
module.exports.plan = plan;
