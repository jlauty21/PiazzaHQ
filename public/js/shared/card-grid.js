// Card grid: the fixed grid a "Cards" layout snaps to, shared by the app's layout editor and the wall display's Live Edit.
// Pure math, no DOM. A card keeps its place in the same x / y / w / h percentages every widget uses (so saving, copying, rotating and the agent API
// need to know nothing new); this only decides which percentages are allowed: whole cells, with an equal gutter between cards and around the edge.
// The gutter is the same number of pixels sideways and up-down, so on a screen that is not square it is a different percentage on each axis.
(function (root) {
  const GUTTER = 0.018;                 // gutter as a share of the screen's shorter side
  const round3 = (n) => Math.round(n * 1000) / 1000;

  // How many cells a screen of this shape has: roughly square cells, 12 across on a wide screen and 8 across on a tall one.
  function dims(W, H) {
    const portrait = H > W;
    return portrait ? { cols: 8, rows: Math.max(6, Math.round(8 * H / W)) } : { cols: 12, rows: Math.max(4, Math.round(12 * H / W)) };
  }

  // Everything a caller needs to place cards on a W x H screen (any units: only the shape matters).
  function grid(W, H) {
    W = W > 0 ? W : 1920; H = H > 0 ? H : 1080;
    const { cols, rows } = dims(W, H);
    const gpx = GUTTER * Math.min(W, H);
    const gx = gpx / W * 100, gy = gpx / H * 100;
    const cw = (100 - (cols + 1) * gx) / cols, ch = (100 - (rows + 1) * gy) / rows;
    return { cols, rows, gx, gy, cw, ch };
  }

  // The cell box (column, row, columns spanned, rows spanned) nearest to a percentage box, then that cell box back as exact percentages.
  function cellOf(box, g) {
    const cs = Math.min(g.cols, Math.max(1, Math.round((box.w + g.gx) / (g.cw + g.gx))));
    const rs = Math.min(g.rows, Math.max(1, Math.round((box.h + g.gy) / (g.ch + g.gy))));
    const c = Math.min(g.cols - cs, Math.max(0, Math.round((box.x - g.gx) / (g.cw + g.gx))));
    const r = Math.min(g.rows - rs, Math.max(0, Math.round((box.y - g.gy) / (g.ch + g.gy))));
    return { c, r, cs, rs };
  }
  function boxOf(cell, g) {
    return {
      x: round3(g.gx + cell.c * (g.cw + g.gx)), y: round3(g.gy + cell.r * (g.ch + g.gy)),
      w: round3(cell.cs * g.cw + (cell.cs - 1) * g.gx), h: round3(cell.rs * g.ch + (cell.rs - 1) * g.gy),
    };
  }
  // Snap a percentage box to the grid.
  function settle(box, W, H) { const g = grid(W, H); return boxOf(cellOf(box, g), g); }

  // The first free place (reading left to right, top to bottom) for a card of this size among the boxes already there. When no place is big enough the card is made
  // smaller, the largest size that still fits, instead of landing on top of another card.
  function findFree(size, others, W, H) {
    const g = grid(W, H);
    const want = cellOf({ x: g.gx, y: g.gy, w: size.w, h: size.h }, g);
    const taken = (others || []).map((o) => cellOf(o, g));
    const free = (c, r, cs, rs) => !taken.some((t) => c < t.c + t.cs && t.c < c + cs && r < t.r + t.rs && t.r < r + rs);
    const sizes = [];
    for (let cs = want.cs; cs >= 1; cs--) for (let rs = want.rs; rs >= 1; rs--) sizes.push({ cs, rs });
    sizes.sort((a, b) => (b.cs * b.rs - a.cs * a.rs) || (Math.abs(a.cs / a.rs - want.cs / want.rs) - Math.abs(b.cs / b.rs - want.cs / want.rs)));
    for (const s of sizes) for (let r = 0; r + s.rs <= g.rows; r++) for (let c = 0; c + s.cs <= g.cols; c++) if (free(c, r, s.cs, s.rs)) return boxOf({ c, r, cs: s.cs, rs: s.rs }, g);
    return boxOf({ c: 0, r: 0, cs: 1, rs: 1 }, g);   // the screen is completely full: one cell at the top, for the person to move
  }

  // ── Tiles: cards never overlap, and moving or resizing one moves the others out of its way ──
  // A "cell box" is { id, c, r, cs, rs } (column, row, columns, rows). overlaps() is the one test every function below uses.
  const overlaps = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;
  const clampN = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  // Where the nearest free spot of this size is, measured from where the tile was (columns + rows away), among the cell boxes already placed. null when there is none.
  function nearestFree(size, from, placed, g, also) {
    let best = null, bestScore = Infinity;
    for (let r = 0; r + size.rs <= g.rows; r++) {
      for (let c = 0; c + size.cs <= g.cols; c++) {
        const cand = { c, r, cs: size.cs, rs: size.rs };
        if (placed.some((p) => overlaps(p, cand))) continue;
        // the main thing is how far it moves; ties go to the spot nearest the place the dragged tile has just left, so two tiles of one size simply swap
        const score = (Math.abs(c - from.c) + Math.abs(r - from.r)) * 1000 + (also ? Math.abs(c - also.c) + Math.abs(r - also.r) : 0);
        if (score < bestScore) { bestScore = score; best = cand; }
      }
    }
    return best;
  }

  // Put tile `id` at `target` ({ c, r } and optionally a new { cs, rs }). A tile it lands on is moved to the nearest free spot, the same size; nothing else moves and nothing is
  // ever made smaller. Returns the whole new arrangement (a new array of cell boxes), or null when a tile has nowhere to go (the move is refused).
  function place(cells, id, target, g) {
    const list = cells.map((x) => ({ ...x }));
    const me = list.find((x) => x.id === id);
    if (!me) return null;
    const before = { c: me.c, r: me.r };
    const cs = clampN(Math.round(target.cs == null ? me.cs : target.cs), 1, g.cols), rs = clampN(Math.round(target.rs == null ? me.rs : target.rs), 1, g.rows);
    me.cs = cs; me.rs = rs;
    me.c = clampN(Math.round(target.c), 0, g.cols - cs); me.r = clampN(Math.round(target.r), 0, g.rows - rs);
    const origin = new Map(cells.map((x) => [x.id, { c: x.c, r: x.r }]));
    const hit = list.filter((o) => o !== me && overlaps(o, me)).sort((a, b) => (a.r - b.r) || (a.c - b.c));
    const placed = [me, ...list.filter((o) => o !== me && !hit.includes(o))];
    for (const o of hit) {
      const spot = nearestFree({ cs: o.cs, rs: o.rs }, origin.get(o.id), placed, g, before);
      if (!spot) return null;
      o.c = spot.c; o.r = spot.r; placed.push(o);
    }
    return list;
  }

  // Make a set of boxes (percentages, in any state: off the grid, on top of each other) into a clean tile layout: each one on whole cells, none overlapping.
  // Reading order decides who keeps a place; a box that would land on one already placed goes to the nearest free spot of its size, or a smaller one when the screen is full.
  // Returns the new boxes in the same order as the input.
  function tidy(boxes, W, H) {
    const g = grid(W, H);
    const order = boxes.map((b, i) => ({ b, i })).sort((p, q) => (p.b.y - q.b.y) || (p.b.x - q.b.x) || (p.i - q.i));
    const placed = [], out = new Array(boxes.length);
    for (const { b, i } of order) {
      const cell = cellOf(b, g);
      let spot = placed.some((p) => overlaps(p, cell)) ? nearestFree(cell, cell, placed, g) : cell;
      if (!spot) { const f = cellOf(findFree({ w: b.w, h: b.h }, placed.map((p) => boxOf(p, g)), W, H), g); spot = f; }
      placed.push(spot);
      out[i] = boxOf(spot, g);
    }
    return out;
  }

  // How a grid calendar shows its events: 'names' (name on up to two lines, no time), 'list' (dots, with the coming days written out beside or under the month), 'blocks'
  // (each name on its color) or 'times' (time, then name). A card starts with names, a Freeform calendar with times; so does a card that was told to show end times.
  function calEventStyle(w) {
    if (w && ['names', 'list', 'blocks', 'times'].includes(w.calEventStyle)) return w.calEventStyle;
    return w && w.card && !w.photoFullscreenBg && !w.calShowEndTime ? 'names' : 'times';
  }
  // Wrapping of those names: what was chosen, else two lines for 'names' and one for the rest.
  function calWrapMode(w) {
    const v = w && w.calWrap;
    if (v === 'clamp2' || v === 'off') return v;
    if (v === true || v === 'on') return 'on';
    return calEventStyle(w) === 'names' ? 'clamp2' : 'off';
  }

  // Hours to choose from, for the calendar's "Days with hours".
  const hourName = (h) => (h === 0 || h === 24 ? 'Midnight' : h === 12 ? 'Noon' : h < 12 ? h + ' am' : h - 12 + ' pm');
  const calHourOptions = (a, b, now) => Array.from({ length: b - a + 1 }, (_, i) => a + i).map((h) => `<option value="${h}" ${Number(now) === h ? 'selected' : ''}>${hourName(h)}</option>`).join('');

  const api = { calHourOptions, calEventStyle, calWrapMode, grid, settle, findFree, cellOf, boxOf, overlaps, place, tidy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardGrid = api;
})(typeof window !== 'undefined' ? window : globalThis);
