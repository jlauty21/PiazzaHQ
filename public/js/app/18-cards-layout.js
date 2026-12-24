// Cards layout (app side): the Freeform / Cards switch in the layout editor, snapping a card to the fixed grid (js/shared/card-grid.js), where a new widget goes,
// the Card settings in a widget's panel, and the settings of the Day card. The wall display draws the cards (js/display/23-cards.js, css/display/10-cards.css).
// A card is a widget with `card` set ('light', 'dark' or 'glass'); `cardTint` adds a soft color. Its x / y / w / h stay ordinary percentages, always on whole grid cells.
// A Cards layout is a board of TILES: the editor shows the grid's slots, a card is dragged from slot to slot (the others step aside, see CardGrid.place), it is resized by whole
// cells (a grip, or the size buttons in its settings), and two cards can never overlap. Everything free-form (loose corners, any size, overlap) belongs to the Freeform layout.

// Widgets that are never cards: a decoration floats over the others, and a full-screen photo is the background.
const CARD_EXEMPT_TYPES = ['decoration'];
let _cardsEditorOn = false;   // an empty layout switched to Cards: the widgets added next are cards
function cardEligible(w) { return !!w && !CARD_EXEMPT_TYPES.includes(w.type) && !w.photoFullscreenBg; }
function layoutIsCards() { return _cardsEditorOn || (layoutWidgets || []).some((w) => w && w.card); }
// The shape the editor's stage has: the same grid the wall uses for a screen of that shape.
function cardStageSize() { return layoutOrientation === 'portrait' ? [1080, 1920] : [1920, 1080]; }
function cardSettleApp(w) {
  const [W, H] = cardStageSize();
  Object.assign(w, CardGrid.settle({ x: w.x, y: w.y, w: w.w, h: w.h }, W, H));
}
function cardBoxesOf(list, except) { return list.filter((o) => o !== except && o.card && cardEligible(o)).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h })); }

// ── Card look: the colors, the background and "dark at night" of the whole layout ──
// The same four fields sit on every card (js/display/27-cards-rich.js), so saving, copying and templates carry them. A layout made before this has none of them: it keeps its
// plain look until someone picks a color set here.
const CARD_SETS_APP = [['', 'Classic', ['#fbfaf7', '#fbfaf7', '#fbfaf7', '#fbfaf7'], '#20242c'], ['pastel', 'Soft Pastel', ['#4f82e8', '#33a874', '#ea8238', '#e0608f'], '#ffffff'], ['warm', 'Warm', ['#cf6b2c', '#6f8d47', '#bd8618', '#c45c62'], '#fdf7ec'], ['ocean', 'Ocean', ['#2b74c4', '#128fa3', '#1f9a7c', '#5269c9'], '#f5fbfe'], ['evening', 'Evening', ['#7fabff', '#b9a3ff', '#ff9abb', '#fbcf5e'], '#211d3a']];
const CARD_BGS_APP = [['', 'Theme', 'var(--bg)'], ['dawn', 'Dawn', 'linear-gradient(135deg,#ffd9c0,#f8c4d4 45%,#cfc3f2)'], ['sky', 'Sky', 'linear-gradient(160deg,#a9d1f7,#dcecf9 60%,#f2f1e6)'], ['sage', 'Sage', 'linear-gradient(145deg,#c6d8bf,#e3e6cf 55%,#d3ddd8)'], ['dusk', 'Dusk', 'linear-gradient(150deg,#3b2f66,#7a4a7c 55%,#c4746d)'], ['night', 'Night', 'linear-gradient(155deg,#0d1330,#1d2650 60%,#33305e)'], ['photo', 'Your photos, blurred', 'linear-gradient(150deg,#6c8a6a,#b98e63 55%,#4b5a78)']];
const CARD_LOOK_KEYS = ['cardSet', 'cardAuto', 'cardBg'];
function cardLookOf() { const w = (layoutWidgets || []).find((x) => x && x.card && cardEligible(x)); return w ? { cardSet: w.cardSet || '', cardAuto: !!w.cardAuto, cardBg: w.cardBg || '' } : { cardSet: 'pastel', cardAuto: false, cardBg: '' }; }
function cardLookPut(w, look) { CARD_LOOK_KEYS.forEach((k) => { if (look[k]) w[k] = look[k]; else delete w[k]; }); }
function cardLookSet(part) { const look = { ...cardLookOf(), ...part }; layoutWidgets.filter((x) => x.card && cardEligible(x)).forEach((x) => cardLookPut(x, look)); }
function openCardLook() {
  const draw = () => {
    const l = cardLookOf();
    showSheet(`<div class="card-look"><div class="card-look-top"><h3>Card look</h3><button type="button" class="card-look-done" id="card-look-done">Done</button></div>
      <div class="card-look-lbl">Colors</div>
      <div class="card-look-grid">${CARD_SETS_APP.map(([k, name, dots, base]) => `<button type="button" class="card-look-opt${l.cardSet === k ? ' on' : ''}" data-set="${k}" aria-pressed="${l.cardSet === k}"><span class="card-look-pic" style="background:${base}">${k ? dots.map((c) => `<i style="background:${c}"></i>`).join('') : '<i style="background:#c9ccd3"></i>'}</span><span>${name}</span></button>`).join('')}</div>
      <div class="card-look-more${l.cardSet ? '' : ' off'}">
        <div class="card-look-lbl">Background</div>
        <div class="card-look-grid">${CARD_BGS_APP.map(([k, name, css]) => `<button type="button" class="card-look-opt${l.cardBg === k ? ' on' : ''}" data-bg="${k}" aria-pressed="${l.cardBg === k}"><span class="card-look-pic" style="background:${css}"></span><span>${name}</span></button>`).join('')}</div>
        <label class="card-look-row"><span><b>Dark at night</b><small>Light by day, dark from sunset to sunrise.</small></span><input type="checkbox" class="sw" id="card-look-auto" ${l.cardAuto ? 'checked' : ''} ${l.cardSet === 'evening' ? 'disabled' : ''}></label>
      </div></div>`);
    const change = (part) => { snapshotLayout(); cardLookSet(part); autoSaveLayout(); const box = $('chore-sheet').firstElementChild, y = box.scrollTop; draw(); $('chore-sheet').firstElementChild.scrollTop = y; };
    $('card-look-done').addEventListener('click', closeSheet);
    document.querySelectorAll('.card-look [data-set]').forEach((b) => b.addEventListener('click', () => change({ cardSet: b.dataset.set, ...(b.dataset.set ? {} : { cardBg: '', cardAuto: false }) })));
    document.querySelectorAll('.card-look [data-bg]').forEach((b) => b.addEventListener('click', () => change({ cardBg: b.dataset.bg })));
    $('card-look-auto').addEventListener('change', (e) => change({ cardAuto: e.target.checked }));
  };
  draw();
}

// A new widget in a Cards layout: a card, in the first free place.
function cardPlaceNew(nw) {
  if (!layoutIsCards() || !cardEligible(nw)) return;
  const [W, H] = cardStageSize();
  cardLookPut(nw, cardLookOf());
  nw.card = 'light';
  Object.assign(nw, CardGrid.findFree({ w: nw.w, h: nw.h }, cardBoxesOf(layoutWidgets, nw), W, H));
}

// Switch the layout being edited (this orientation) to Cards: every widget becomes a card on the grid, in reading order, and one that would land on another
// is moved to the next free place. The place each widget had is kept with it (preCards), so switching back puts every widget exactly where it was.
function cardsTurnOn() {
  _cardsStash = []; cardsStashSave();      // a fresh conversion starts from the widgets that are here now
  const [W, H] = cardStageSize();
  const list = layoutWidgets.filter(cardEligible).sort((a, b) => (a.y - b.y) || (a.x - b.x)), look = cardLookOf();      // a new Cards layout starts in Soft Pastel
  list.forEach((w) => {
    cardLookPut(w, look);
    if (!w.card && !w.preCards) w.preCards = { x: w.x, y: w.y, w: w.w, h: w.h };      // where it was, for turning Cards off again
    w.card = w.card || 'light';
  });
  const boxes = CardGrid.tidy(list.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h })), W, H);
  list.forEach((w, i) => Object.assign(w, boxes[i]));
  _cardsEditorOn = true;
}
// Back to Freeform: a widget that was moved onto the grid goes back to where it was; one added while Cards was on (it has no earlier place) stays where it is.
function cardsTurnOff() {
  layoutWidgets.forEach((w) => {
    if (w.preCards && [w.preCards.x, w.preCards.y, w.preCards.w, w.preCards.h].every(Number.isFinite)) Object.assign(w, w.preCards);
    delete w.preCards; delete w.card; delete w.cardTint; cardLookPut(w, {});
  });
  // Widgets taken out while Cards was on come back where they were in Freeform (unless Undo already brought one back).
  _cardsStash.forEach((s) => {
    if (!s || layoutWidgets.some((x) => x.id === s.id)) return;
    const w = { ...s };
    if (w.preCards && [w.preCards.x, w.preCards.y, w.preCards.w, w.preCards.h].every(Number.isFinite)) Object.assign(w, w.preCards);
    delete w.preCards; delete w.card; delete w.cardTint; cardLookPut(w, {});
    layoutWidgets.push(w);
  });
  _cardsStash = []; cardsStashSave();
  _cardsEditorOn = false;
}

// ── Removing a card does not remove it from Freeform ──
// Taking a widget out of a Cards layout that was converted from Freeform keeps a copy aside (a setting, per screen and shape), so turning Cards off
// puts it back where it was. The wall never sees the copy. A widget that only ever existed as a card (no earlier place) is simply removed.
let _cardsStash = [];
const cardsStashKey = () => (typeof currentDisplaySlug === 'string' ? currentDisplaySlug : '') + ':' + layoutOrientation;
async function cardsStashLoad() {
  _cardsStash = [];
  try {
    const s = await apiFetch('/api/settings');
    const all = s && s.cards_freeform_stash ? JSON.parse(s.cards_freeform_stash) : {};
    if (all && Array.isArray(all[cardsStashKey()])) _cardsStash = all[cardsStashKey()];
  } catch { _cardsStash = []; }
}
async function cardsStashSave() {
  try {
    const s = await apiFetch('/api/settings');
    const all = s && s.cards_freeform_stash ? JSON.parse(s.cards_freeform_stash) : {};
    if (_cardsStash.length) all[cardsStashKey()] = _cardsStash; else delete all[cardsStashKey()];
    await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ cards_freeform_stash: JSON.stringify(all) }) });
  } catch {}
}
// The one way the editor removes a widget.
function removeLayoutWidget(id) {
  const w = layoutWidgets.find((x) => x.id === id);
  if (w && layoutIsCards() && w.card && w.preCards) {
    _cardsStash = _cardsStash.filter((s) => s.id !== id).concat([{ ...w }]);
    cardsStashSave();
    showToast('Removed from Cards. It is still in your Freeform layout.');
  }
  layoutWidgets = layoutWidgets.filter((x) => x.id !== id);
}
// ── The tile board ──
// The cards of the layout being edited as cell boxes, on the grid of the screen shape being edited.
function cardCells(g) { return layoutWidgets.filter((x) => x.card && cardEligible(x)).map((x) => ({ id: x.id, ...CardGrid.cellOf(x, g) })); }
// Apply an arrangement (cell boxes from CardGrid.place) to the widgets.
function cardApply(list, g) {
  list.forEach((c) => { const ww = layoutWidgets.find((x) => x.id === c.id); if (!ww) return; Object.assign(ww, CardGrid.boxOf(c, g)); if (typeof appRotSyncGeometry === 'function') appRotSyncGeometry(ww); });
}
// The grid's empty slots drawn behind the cards, so the editor reads as a board of tiles.
function cardsDecorateCanvas(canvas) {
  const on = layoutIsCards();
  canvas.classList.toggle('cards-board', on);
  if (!on) return;
  const [W, H] = cardStageSize(), g = CardGrid.grid(W, H);
  const slots = document.createElement('div');
  slots.className = 'card-slots';
  let html = '';
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) { const b = CardGrid.boxOf({ c, r, cs: 1, rs: 1 }, g); html += `<div class="card-slot" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%"></div>`; }
  slots.innerHTML = html;
  canvas.appendChild(slots);
}
// Move and resize one card as a tile: it follows the finger, a dashed slot shows where it will land, and the cards in the way step aside as you go. Let go where no card
// can make room and nothing changes.
function cardTileDrag(e, w, el, mode) {
  const canvas = $('editor-canvas');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const [W, H] = cardStageSize(), g = CardGrid.grid(W, H);
  const cells = cardCells(g);
  const me = cells.find((c) => c.id === w.id);
  if (!me) return;
  const sx = e.clientX, sy = e.clientY, start = { x: w.x, y: w.y, w: w.w, h: w.h };
  const els = new Map(); canvas.querySelectorAll('.editor-widget').forEach((n) => els.set(n.dataset.id, n));
  const ghost = document.createElement('div'); ghost.className = 'card-ghost'; canvas.appendChild(ghost);
  let moved = false, arr = null;
  el.classList.add('dragging');
  const show = (c, node) => { const b = CardGrid.boxOf(c, g); node.style.left = b.x + '%'; node.style.top = b.y + '%'; node.style.width = b.w + '%'; node.style.height = b.h + '%'; };
  function onMove(ev) {
    const dx = ((ev.clientX - sx) / rect.width) * 100, dy = ((ev.clientY - sy) / rect.height) * 100;
    if (!moved && Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) return;
    moved = true;
    let target;
    if (mode === 'move') {
      el.style.left = (start.x + dx) + '%'; el.style.top = (start.y + dy) + '%';
      const c = CardGrid.cellOf({ x: start.x + dx, y: start.y + dy, w: start.w, h: start.h }, g);
      target = { c: c.c, r: c.r };
    } else {
      el.style.width = Math.max(2, start.w + dx) + '%'; el.style.height = Math.max(2, start.h + dy) + '%';
      const c = CardGrid.cellOf({ x: start.x, y: start.y, w: Math.max(1, start.w + dx), h: Math.max(1, start.h + dy) }, g);
      target = { c: me.c, r: me.r, cs: Math.min(c.cs, g.cols - me.c), rs: Math.min(c.rs, g.rows - me.r) };
    }
    arr = CardGrid.place(cells, w.id, target, g);
    const shown = arr || cells;
    shown.forEach((c) => { if (c.id !== w.id && els.get(c.id)) show(c, els.get(c.id)); });
    const mine = shown.find((c) => c.id === w.id);
    const gc = arr ? mine : { ...me, ...target, cs: target.cs || me.cs, rs: target.rs || me.rs };
    show(gc, ghost); ghost.classList.toggle('bad', !arr);
  }
  function onUp() {
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
    el.classList.remove('dragging'); ghost.remove();
    if (!moved) return;
    const changed = arr && arr.some((c) => { const o = cells.find((x) => x.id === c.id); return o.c !== c.c || o.r !== c.r || o.cs !== c.cs || o.rs !== c.rs; });
    if (changed) { snapshotLayout(); cardApply(arr, g); }
    else if (!arr) showToast('No room there. Move or shrink another card first.');
    rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel();
  }
  window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
}
// One step with the buttons: a card one column or row bigger or smaller, or one cell over (the same rule as dragging: the cards in the way step aside).
function cardNudge(w, dc, dr, dcs, drs) {
  const [W, H] = cardStageSize(), g = CardGrid.grid(W, H), cells = cardCells(g), me = cells.find((c) => c.id === w.id);
  if (!me) return false;
  const cs = Math.max(1, me.cs + dcs), rs = Math.max(1, me.rs + drs);
  const arr = CardGrid.place(cells, w.id, { c: me.c + dc, r: me.r + dr, cs, rs }, g);
  const mine = arr && arr.find((c) => c.id === w.id);
  if (!arr) { showToast('No room there. Move or shrink another card first.'); return false; }
  if (mine.cs === me.cs && mine.rs === me.rs && mine.c === me.c && mine.r === me.r) { showToast(dcs || drs ? 'That is as big or as small as a card can be here.' : 'That is the edge of the screen.'); return false; }
  snapshotLayout(); cardApply(arr, g);
  rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel();
  return true;
}
function cardResizeBy(w, dcs, drs) { return cardNudge(w, 0, 0, dcs, drs); }
// An older Cards layout, opened in the editor: every card on whole cells, none on top of another. Saved again if anything had to move.
function cardsTidyLoaded() {
  const cards = layoutWidgets.filter((x) => x.card && cardEligible(x));
  if (!cards.length) return;
  cards.forEach((x) => { delete x.locked; });      // a tile can always be stepped aside, so it is never locked in place
  const [W, H] = cardStageSize();
  const boxes = CardGrid.tidy(cards.map((x) => ({ x: x.x, y: x.y, w: x.w, h: x.h })), W, H);
  let changed = false;
  cards.forEach((x, i) => { const b = boxes[i]; if (Math.abs(b.x - x.x) > 0.01 || Math.abs(b.y - x.y) > 0.01 || Math.abs(b.w - x.w) > 0.01 || Math.abs(b.h - x.h) > 0.01) { Object.assign(x, b); changed = true; } });
  if (changed) setTimeout(() => { autoSaveLayout(); showToast('Cards tidied up so none overlap.'); }, 300);
}

function syncCardsButtons() {
  const on = layoutIsCards();
  const b = $('cards-btn');
  if (b) { b.textContent = on ? 'Cards ✓' : 'Cards ○'; b.classList.toggle('on', on); }
  const hint = $('layout-hint');
  if (hint) hint.textContent = on ? 'Tap a card to select it · Drag it to another square, the others step aside · Drag its corner to resize' : 'Tap to select · Tap again to reach a widget underneath · Drag to move · Drag corner to resize';
  const lk = $('card-look-btn'); if (lk) lk.hidden = !on;
  const s = $('snap-btn');
  if (s) { s.disabled = on; s.title = on ? 'A Cards layout always snaps to its grid' : ''; s.style.opacity = on ? '0.45' : ''; }
}
function wireCardsToggle() {
  const b = $('cards-btn');
  if (!b) return;
  $('card-look-btn').addEventListener('click', openCardLook);
  _cardsEditorOn = false;
  b.addEventListener('click', () => {
    snapshotLayout();
    if (layoutIsCards()) cardsTurnOff(); else cardsTurnOn();
    selectedId = null;
    rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel();
    syncCardsButtons();
    showToast(layoutIsCards() ? 'Cards layout on. Widgets snap to the grid.' : 'Freeform layout. Widgets are back where they were.');
  });
  syncCardsButtons();
}

// ── Card settings in a widget's panel (only in a Cards layout) ──
const CARD_TINT_SWATCHES = [['', 'None', '#ffffff'], ['sun', 'Yellow', '#fff0bd'], ['sky', 'Blue', '#d9e8ff'], ['rose', 'Pink', '#fde0ea'], ['lilac', 'Purple', '#e7defb'], ['mint', 'Green', '#d6f1e1'], ['peach', 'Orange', '#fde1d1']];
// part 'size' = the Width / Height / Move steppers (Position tab), 'look' = the card's style and tint (Style tab)
function cardSettingsHtml(w, part) {
  if (!layoutIsCards() || !cardEligible(w)) return '';
  const look = (w.card === 'dark' || w.card === 'glass') ? w.card : 'light';
  const [W, H] = cardStageSize(), g = CardGrid.grid(W, H), me = CardGrid.cellOf(w, g);
  const stepBtn = 'width:34px;height:34px;border-radius:9px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:16px;cursor:pointer;padding:0';
  const stepper = (label, key, val, unit) => `<div style="display:flex;align-items:center;gap:6px"><span style="font-size:12px;color:var(--muted);min-width:44px">${label}</span><button type="button" class="card-step" data-step="${key}-" style="${stepBtn}" aria-label="Smaller">−</button><span style="min-width:60px;text-align:center;font-size:13px">${val} ${unit}</span><button type="button" class="card-step" data-step="${key}+" style="${stepBtn}" aria-label="Bigger">+</button></div>`;
  if (part === 'size') return `<div class="settings-row" id="card-size-row">
      <label>Size and place ${infoBtn("A card sits on the grid, one tile per square. Drag it to another place or use the arrows, and use the size buttons or the corner of the card to change how many squares it covers. Cards never overlap: the ones in the way step aside.")}</label>
      <div style="display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center">
        ${stepper('Width', 'w', me.cs, me.cs === 1 ? 'column' : 'columns')}
        ${stepper('Height', 'h', me.rs, me.rs === 1 ? 'row' : 'rows')}
        <div style="display:flex;align-items:center;gap:6px"><span style="font-size:12px;color:var(--muted);min-width:44px">Move</span>
          <button type="button" class="card-step" data-step="left" style="${stepBtn}" aria-label="Left">←</button><button type="button" class="card-step" data-step="up" style="${stepBtn}" aria-label="Up">↑</button><button type="button" class="card-step" data-step="down" style="${stepBtn}" aria-label="Down">↓</button><button type="button" class="card-step" data-step="right" style="${stepBtn}" aria-label="Right">→</button></div>
      </div>
    </div>`;
  return `<div class="settings-row" id="card-settings-row">
      <label>Card</label>
      <select class="form-input" id="card-look-select">
        <option value="light" ${look === 'light' ? 'selected' : ''}>Light</option>
        <option value="dark" ${look === 'dark' ? 'selected' : ''}>Dark</option>
        <option value="glass" ${look === 'glass' ? 'selected' : ''}>Glass (see-through)</option>
      </select>
      <div id="card-tint-swatches" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        ${CARD_TINT_SWATCHES.map(([key, name, hex]) => `<button type="button" class="card-tint-swatch" data-tint="${key}" title="${name}" aria-label="${name}" style="width:30px;height:30px;border-radius:50%;background:${hex};border:2px solid ${(w.cardTint || '') === key ? 'var(--accent)' : 'var(--border)'};cursor:pointer;padding:0"></button>`).join('')}
      </div>
    </div>`;
}
function wireCardSettings(w) {
  document.querySelectorAll('.card-step').forEach((b) => b.addEventListener('click', () => {
    const s = b.dataset.step;
    const d = { 'w-': [0, 0, -1, 0], 'w+': [0, 0, 1, 0], 'h-': [0, 0, 0, -1], 'h+': [0, 0, 0, 1], left: [-1, 0, 0, 0], right: [1, 0, 0, 0], up: [0, -1, 0, 0], down: [0, 1, 0, 0] }[s];
    if (d) cardNudge(w, ...d);
  }));
  const sel = $('card-look-select');
  if (!sel) return;
  sel.addEventListener('change', (e) => {
    snapshotLayout();
    if (e.target.value === 'off') { delete w.card; delete w.cardTint; delete w.preCards; } else { w.card = e.target.value; cardSettleApp(w); }
    rebuildCanvas(); drawWidgetSettingsPanel(); syncCardsButtons();
  });
  document.querySelectorAll('.card-tint-swatch').forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.tint) w.cardTint = btn.dataset.tint; else delete w.cardTint;
    drawWidgetSettingsPanel(); autoSaveLayout();
  }));
}

// ── Day card settings ──
function drawWidgetSettingsPanel_Build_daycard(_c) {
  const { w, _st } = _c;
  _st.typeSpecificHtml = wsGroup('', wsField('Heading', `<input class="form-input" id="dc-title" type="text" maxlength="24" placeholder="Day" value="${escapeHtml(w.dcTitle || '')}">`)
    + wsSlider('dc-font-range', 'Text Size', w.dcFontPx || 16, { min: 10, max: 40 })
    + wsTimeFormat('dc-time-format', w.clockTimeFormat));
}
function drawWidgetSettingsPanel_Wire_daycard(_c) {
  const { w } = _c;
  $('dc-title').addEventListener('input', (e) => { const v = e.target.value.trim(); if (v) w.dcTitle = v; else delete w.dcTitle; });
  $('dc-font-range').addEventListener('input', (e) => { w.dcFontPx = parseInt(e.target.value, 10); $('dc-font-val').textContent = w.dcFontPx + 'px'; });
  $('dc-time-format').addEventListener('change', (e) => { if (e.target.value === 'default') delete w.clockTimeFormat; else w.clockTimeFormat = e.target.value; });
}
