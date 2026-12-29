// Theme studio, control-app side: the "My themes" list and one editor for theme recipes (see public/js/shared/theme-recipe.js), filled in three ways:
// from a photo's colors (nothing leaves this device), by hand, or from a description by an AI (when an AI key is set in Settings). Opened from the theme picker
// (openThemePicker in 03-family-hub-tab.js). The server side is src/theme-recipes.js (and src/ai-assist.js for the description box).
const TS_DECOS = [['g:✨', 'Sparkles'], ['g:❄️', 'Snow'], ['g:🍂', 'Leaves'], ['g:🌸', 'Petals'], ['g:⭐', 'Stars'], ['g:💗', 'Hearts'], ['g:🎈', 'Balloons'], ['g:🦇', 'Bats'],
  ['g:🎃', 'Pumpkins'], ['g:🎄', 'Trees'], ['g:🌿', 'Greenery'], ['g:🫧', 'Bubbles'], ['g:🔥', 'Embers'], ['s:circle', 'Dots'], ['s:ring', 'Rings'], ['s:star', 'Stars (one color)'], ['s:heart', 'Hearts (one color)']];
const TS_MOTIONS = [['fall', 'Falls'], ['rise', 'Rises'], ['float', 'Floats slowly'], ['twinkle', 'Twinkles']];
const TS_STYLES = [['linear', 'Smooth gradient'], ['radial', 'Spotlight'], ['solid', 'Solid color'], ['stripes', 'Soft stripes'], ['dots', 'Soft dots'], ['aurora', 'Aurora glow'],
  ['linen', 'Linen'], ['wood', 'Wood planks'], ['brick', 'Brick wall'], ['marble', 'Marble'], ['lines', 'Lined paper'], ['grid', 'Grid paper'], ['felt', 'Letter board'], ['chalk', 'Chalkboard']];
const TS_SOURCE = { hand: 'Made by you', photo: 'Made from a photo', ai: 'Made by an AI assistant', 'ai-key': 'Made with your AI key', library: 'From the shared library' };
let _ts = null;          // { view: 'list' | 'edit', id, work, fixes, ctx }

function tsBtn(kind) {
  return kind === 'main' ? 'background:var(--accent);border:none;border-radius:9px;color:#fff;padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer'
    : 'background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:9px;padding:8px 14px;font-size:13px;cursor:pointer';
}
const tsSetBody = (html) => { $('ts-body').innerHTML = html; };

// ── working copy of a recipe, in the shape the editor's boxes use ─────────────────────────────────────
// the photo settings for the picture just chosen (its colors are already read): the veil starts at the least that keeps the text readable, but not below a gentle 0.45
function tsPhotoState() {
  const n = ThemeRecipe.normalize(tsToRecipe(_ts.work), { name: _ts.work.name });
  const mood = n.ok ? n.recipe.mood : 'dark', m = (_ts.photoMin && _ts.photoMin[mood]) || 0.5;
  return { file: '', dim: Math.max(m, 0.45), min: m, fit: 'cover', zoom: 1, x: 50, y: 50, ar: _ts.photoAr || 0 };
}
function tsBlank() { return { name: '', bg: ['#16213e', '#2a3f6b'], style: 'linear', accent: '#7fd4ff', textMode: 'auto', font: '', decos: [] }; }
function tsFromRecipe(r) {
  const light = ThemeRecipe.contrast(r.palette.text, '#ffffff') < ThemeRecipe.contrast(r.palette.text, '#000000');   // text closer to white than to black?
  return { name: r.name, bg: r.palette.background.slice(0, 3), style: r.background.style, accent: r.palette.accent, textMode: light ? 'light' : 'dark', font: r.font || '',
    decos: (r.decorations || []).map((d) => ({ key: d.glyph ? 'g:' + d.glyph : 's:' + d.shape, motion: d.motion, count: d.count, color: d.color })),
    photo: r.photo ? { file: r.photo.file, dim: r.photo.dim, min: r.photo.min, fit: r.photo.fit || 'cover', zoom: r.photo.zoom || 1, x: r.photo.x == null ? 50 : r.photo.x, y: r.photo.y == null ? 50 : r.photo.y, ar: r.photo.ar || 0 } : null };
}
const TS_PENDING = 'themebg_pending.jpg';     // stands in for the picture's file name until it is uploaded on Save
function tsToRecipe(w) {
  const r = { name: w.name, palette: { background: w.bg, accent: w.accent }, background: { style: w.style, angle: 160 }, font: w.font,
    decorations: w.decos.filter((d) => d.key).map((d) => (d.key.startsWith('g:') ? { glyph: d.key.slice(2), motion: d.motion, count: d.count } : { shape: d.key.slice(2), motion: d.motion, count: d.count, color: d.color || w.accent })) };
  if (w.textMode === 'light') r.palette.text = '#f4f6fb'; else if (w.textMode === 'dark') r.palette.text = '#1c2030';
  if (w.photo && (w.photo.file || _ts.photoBlob)) r.photo = { file: w.photo.file || TS_PENDING, dim: w.photo.dim, min: w.photo.min, fit: w.photo.fit, zoom: w.photo.zoom, x: w.photo.x, y: w.photo.y, ar: w.photo.ar };
  return r;
}

// ── the list ─────────────────────────────────────────────────────────────────────────────
async function tsShowList() {
  _ts.view = 'list';
  $('ts-title').textContent = 'My themes';
  tsSetBody('<div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div>');
  let list = [];
  try { list = await apiFetch('/api/theme-recipes'); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  const row = (t) => `
    <div class="ts-row" data-id="${t.id}" style="display:flex;gap:10px;align-items:center;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:8px 10px">
      <div style="width:44px;height:44px;border-radius:9px;flex:0 0 auto;background:${ThemeRecipe.swatchCss(t.recipe)}"></div>
      <div style="flex:1 1 auto;min-width:0">
        <div style="font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(t.name)}${t.status === 'draft' ? ' <span style="font-size:11px;font-weight:600;color:var(--accent)">New, not used yet</span>' : ''}</div>
        <div style="font-size:12px;color:var(--muted)">${escapeHtml(TS_SOURCE[t.source] || '')}${t.made_by ? ' · ' + escapeHtml(t.made_by) : ''}${t.shared ? ' · <span style="color:var(--accent)">Shared in the library</span>' : ''}</div>
        ${t.shared ? `<div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="ts-reshare" style="${tsBtn()};padding:4px 10px;font-size:12px">Update shared copy</button><button type="button" class="ts-unshare" style="${tsBtn()};padding:4px 10px;font-size:12px">Stop sharing</button></div>` : (t.source !== 'library' && t.status !== 'draft' && !t.recipe.photo ? `<div style="margin-top:6px"><button type="button" class="ts-share" style="${tsBtn()};padding:4px 10px;font-size:12px">Share…</button></div>` : '')}
      </div>
      ${_ts.ctx ? `<button type="button" class="ts-use" style="${tsBtn('main')}">Use</button>` : ''}
      <button type="button" class="ts-edit" style="${tsBtn()}">Change</button>
      <button type="button" class="ts-del" style="${tsBtn()};color:var(--danger,#e85454);border-color:var(--danger,#e85454)">Delete</button>
    </div>`;
  tsSetBody(`
    <p style="font-size:12.5px;color:var(--muted);margin:0 0 10px">Themes you made, or that an assistant made for you. A theme is only colors, a background and a few falling or floating shapes, and Piazza HQ keeps the text readable on it.</p>
    <div id="ts-list" style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto">${list.length ? list.map(row).join('') : '<div style="font-size:13px;color:var(--muted)">No themes yet. Make one below.</div>'}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
      <button type="button" id="ts-new" style="${tsBtn('main')}">Make a theme</button>
      <button type="button" id="ts-photo" style="${tsBtn()}">From a photo</button>
      <button type="button" id="ts-ai" style="${tsBtn()}">Describe it</button>
      <button type="button" id="ts-sched" style="${tsBtn()}">Schedule themes</button>
      <button type="button" id="ts-library" style="${tsBtn()}">Theme library</button>
    </div>
    <input type="file" id="ts-photo-file" accept="image/*" style="display:none">`);
  _ts.list = list;
}

// ── the editor ───────────────────────────────────────────────────────────────────────────
function tsColor(id, v, label) {
  return `<label style="display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)">${label}<input type="color" id="${id}" value="${escapeHtml(v)}" style="width:54px;height:36px;padding:0;border:1px solid var(--border);border-radius:8px;background:none;cursor:pointer"></label>`;
}
function tsOptions(list, cur) { return list.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === cur ? ' selected' : ''}>${escapeHtml(l)}</option>`).join(''); }

function tsShowEditor() {
  _ts.view = 'edit';
  const w = _ts.work;
  $('ts-title').textContent = _ts.id ? 'Change theme' : 'Make a theme';
  const decoRow = (d, i) => {
    const known = TS_DECOS.some((x) => x[0] === d.key) || !d.key;
    const opts = [['', 'None'], ...TS_DECOS, ...(known ? [] : [[d.key, d.key.slice(2)]])];
    return `<div class="ts-deco" data-i="${i}" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <select class="form-input ts-deco-key" style="flex:1 1 130px">${tsOptions(opts, d.key || '')}</select>
      <select class="form-input ts-deco-motion" style="flex:1 1 110px">${tsOptions(TS_MOTIONS, d.motion || 'fall')}</select>
      <label style="flex:1 1 110px;font-size:12px;color:var(--muted)">How many<input type="range" class="ts-deco-count" min="1" max="40" value="${d.count || 14}" style="width:100%"></label></div>`;
  };
  while (w.decos.length < 3) w.decos.push({ key: '', motion: 'fall', count: 14 });
  tsSetBody(`
    <div id="ts-preview" style="border-radius:12px;position:relative;overflow:hidden;margin:0 auto 6px;display:flex;align-items:center;gap:16px;padding:0 18px;${tsPreviewBoxCss(w)}"></div>
    ${w.photo ? `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:12px;color:var(--muted)">Preview as <button type="button" id="ts-shape-wide" style="${tsBtn()};padding:3px 10px;font-size:12px;${_ts.shape !== 'tall' ? 'border-color:var(--accent)' : ''}">Wide screen</button><button type="button" id="ts-shape-tall" style="${tsBtn()};padding:3px 10px;font-size:12px;${_ts.shape === 'tall' ? 'border-color:var(--accent)' : ''}">Tall screen</button></div>` : ''}
    <div id="ts-fixes" style="font-size:12px;color:var(--muted);min-height:16px;margin-bottom:8px"></div>
    <div class="settings-row"><label>Name</label><input class="form-input" id="ts-name" maxlength="40" value="${escapeHtml(w.name)}" placeholder="Evening glow" autocomplete="off"></div>
    <div class="settings-row"><label>Background</label>
      <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
        ${tsColor('ts-bg0', w.bg[0], 'Top')}${tsColor('ts-bg1', w.bg[1], 'Bottom')}${w.bg[2] ? tsColor('ts-bg2', w.bg[2], 'Third') + '<button type="button" id="ts-bg2-off" style="' + tsBtn() + '">Remove third</button>' : '<button type="button" id="ts-bg2-on" style="' + tsBtn() + '">Add a third color</button>'}
        <select class="form-input" id="ts-style" style="flex:1 1 150px;max-width:220px">${tsOptions(TS_STYLES, w.style)}</select>
      </div></div>
    <div class="settings-row"><label>Highlight color and text</label>
      <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">${tsColor('ts-accent', w.accent, 'Highlight')}
        <select class="form-input" id="ts-text" style="flex:1 1 170px;max-width:240px">${tsOptions([['auto', 'Text color: automatic'], ['light', 'Light text'], ['dark', 'Dark text']], w.textMode)}</select>
        <select class="form-input" id="ts-font" style="flex:1 1 150px;max-width:220px">${tsOptions([['', 'Normal font'], ...ThemeRecipe.FONTS.map((f) => [f, f])], w.font)}</select></div></div>
    <div class="settings-row"><label>Falling and floating shapes</label><div style="display:flex;flex-direction:column;gap:8px">${w.decos.map(decoRow).join('')}</div></div>
    <div class="settings-row" id="ts-photo-row"><label>Photo background</label>${tsPhotoRowHtml(w)}</div>
    ${_ts.photoColors && _ts.source === 'photo' ? `<div style="display:flex;gap:8px;margin-top:10px"><button type="button" id="ts-mood-dark" style="${tsBtn()}">Darker version</button><button type="button" id="ts-mood-light" style="${tsBtn()}">Lighter version</button></div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button type="button" id="ts-save" style="${tsBtn('main')}">Save theme</button>
      ${_ts.ctx ? `<button type="button" id="ts-save-use" style="${tsBtn('main')}">Save and use it</button>` : ''}
      <button type="button" id="ts-back" style="${tsBtn()}">Back</button></div>
    <div id="ts-msg" style="font-size:12px;color:var(--muted);min-height:16px;margin-top:6px"></div>`);
  tsPreview();
  tsWireDrag();
  const p0 = w.photo;
  if (p0 && p0.file && !p0.ar) { const im = new Image(); im.onload = () => { if (_ts && _ts.work && _ts.work.photo === p0 && im.naturalHeight) { p0.ar = Math.round((im.naturalWidth / im.naturalHeight) * 1000) / 1000; tsPreview(); } }; im.src = '/uploads/' + p0.file; }
}
// read the boxes back into the working copy and redraw the preview (what the wall would show, with the readability fixes already applied)
function tsRead() {
  const w = _ts.work, g = (id) => $(id);
  w.name = g('ts-name').value;
  w.bg = [g('ts-bg0').value, g('ts-bg1').value].concat(g('ts-bg2') ? [g('ts-bg2').value] : []);
  w.style = g('ts-style').value; w.accent = g('ts-accent').value; w.textMode = g('ts-text').value; w.font = g('ts-font').value;
  if (w.photo) {
    if (g('ts-photo-dim')) w.photo.dim = Number(g('ts-photo-dim').value) / 100;
    if (g('ts-photo-fit')) w.photo.fit = g('ts-photo-fit').value;
    if (g('ts-photo-zoom')) w.photo.zoom = Number(g('ts-photo-zoom').value) / 100;
  }
  w.decos = [...document.querySelectorAll('#ts-body .ts-deco')].map((row) => ({ key: row.querySelector('.ts-deco-key').value, motion: row.querySelector('.ts-deco-motion').value, count: Number(row.querySelector('.ts-deco-count').value) }));
}
function tsPreview() {
  const n = ThemeRecipe.normalize(tsToRecipe(_ts.work), { name: _ts.work.name, allowPhoto: true });
  const box = $('ts-preview');
  if (!box) return null;
  if (!n.ok) { box.style.background = '#222'; $('ts-fixes').textContent = n.error; return null; }
  const r = n.recipe;
  const aspect = box.clientWidth > 0 && box.clientHeight > 0 ? box.clientWidth / box.clientHeight : (_ts.shape === 'tall' ? 9 / 16 : 16 / 9);
  let css = ThemeRecipe.bgCss(r, aspect);
  if (r.photo && r.photo.file === TS_PENDING && _ts.photoUrl) css = css.replace("url('/uploads/" + TS_PENDING + "')", "url('" + _ts.photoUrl + "')");
  box.style.background = css;
  box.style.color = r.palette.text;
  if (r.font) box.style.fontFamily = `'${r.font}', sans-serif`; else box.style.fontFamily = '';
  const marks = ThemeRecipe.decorationSpecs(r).map((d, i) => {
    const pos = `position:absolute;left:${(i * 31 + 12) % 88}%;top:${(i * 23 + 8) % 70}%;opacity:${d.opacity};`;
    const color = d.shape ? d.color || r.palette.accent : '';
    if (d.shape === 'circle' || d.shape === 'ring') return `<span style="${pos}width:18px;height:18px;border-radius:50%;${d.shape === 'ring' ? 'border:2px solid ' : 'background:'}${color}"></span>`;
    return `<span style="${pos}font-size:26px;line-height:1;${color ? 'color:' + color : ''}">${escapeHtml(d.char)}</span>`;
  }).join('');
  box.innerHTML = `${marks}<div style="font-size:42px;font-weight:600;line-height:1;position:relative">8:42<span style="font-size:15px;margin-left:4px">am</span></div>
    <div style="position:relative"><div style="font-size:15px;font-weight:600">Monday</div><div style="font-size:12px;opacity:0.8">December 21</div>
    <div style="display:inline-block;margin-top:6px;padding:3px 10px;border-radius:99px;background:${r.palette.accent};color:${ThemeRecipe.contrast(r.palette.accent, '#000000') > ThemeRecipe.contrast(r.palette.accent, '#ffffff') ? '#000' : '#fff'};font-size:12px;font-weight:600">Dentist 3:30</div></div>`;
  // one line per notice, so each can be translated on its own
  $('ts-fixes').innerHTML = (n.fixes.length ? n.fixes : ['Text and highlight colors are easy to read on this background.']).map((f) => `<div>${escapeHtml(f)}</div>`).join('');
  return n.recipe;
}

async function tsSave(use) {
  tsRead();
  const msg = $('ts-msg');
  const n = ThemeRecipe.normalize(tsToRecipe(_ts.work), { name: _ts.work.name, allowPhoto: true });
  if (!n.ok) { msg.textContent = n.error; return; }
  const name = _ts.work.name.trim();
  if (!name) { msg.textContent = 'Give the theme a name.'; $('ts-name').focus(); return; }
  if (n.recipe.photo && n.recipe.photo.file === TS_PENDING) {      // the picture goes up first, then the theme that uses it
    msg.textContent = 'Saving the photo…';
    const fd = new FormData(); fd.append('image', _ts.photoBlob, 'photo.jpg');
    let up; try { up = await apiFetch('/api/theme-recipes/photo', { method: 'POST', body: fd }); } catch { up = null; }
    if (!up || !up.file) { msg.textContent = (up && up.error) || 'Could not save the photo. Try again.'; return; }
    n.recipe.photo.file = up.file; _ts.work.photo.file = up.file; _ts.photoBlob = null;
  }
  const body = { recipe: n.recipe, name };
  let r;
  if (_ts.id) r = await apiFetch('/api/theme-recipes/' + _ts.id, { method: 'PUT', body: JSON.stringify({ recipe: n.recipe, name, status: 'ready' }) });
  else r = await apiFetch('/api/theme-recipes', { method: 'POST', body: JSON.stringify({ ...body, source: _ts.source || 'hand' }) });
  if (!r || r.error || (!r.id && !r.ok)) { msg.textContent = (r && r.error) || 'Could not save the theme. Try again.'; return; }
  showToast('Theme saved');
  if (use && _ts.ctx) return tsUse(r.id);
  _ts.id = null; _ts.source = null;
  tsShowList();
}
async function tsUse(id) {
  const ctx = _ts.ctx; if (!ctx) return;
  if (ctx.pick) {      // the New layout wizard is choosing a theme for a layout that does not exist yet
    const found = (await apiFetch('/api/theme-recipes').catch(() => [])).find((x) => x.id === id);
    ctx.pick('recipe:' + id, found ? found.name : '');
    $('theme-studio-overlay').classList.remove('open');
    if (ctx.refresh) ctx.refresh();
    return;
  }
  let r;
  try { r = await apiFetch(`/api/displays/${ctx.display.id}/theme`, { method: 'POST', body: JSON.stringify({ theme: 'recipe:' + id, matchCalendar: false }) }); } catch { r = { error: 'Could not change the theme. Try again.' }; }
  if (r.error) { showToast('❌ ' + r.error); return; }
  cachedDisplays = null;
  showToast('Theme changed ✓');
  $('theme-studio-overlay').classList.remove('open');
  $('theme-picker-overlay').classList.remove('open');
  if (ctx.onDone) ctx.onDone(r);
}

// ── a picture: the colors are read in this browser; the picture itself is only kept on this device (uploaded to it when a theme using it is saved) ──────────────────────
// Reads the file, keeps a copy shrunk to a JPEG of about 1920 pixels in memory and works out how strong a veil its brightest parts need. Returns the palette, or null if unreadable.
async function tsReadPicture(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { showToast('That picture could not be read. Try a JPG or PNG.'); return null; }
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0, 48, 48);
  const data = cx.getImageData(0, 0, 48, 48).data;
  _ts.photoBlob = null; if (_ts.photoUrl) { URL.revokeObjectURL(_ts.photoUrl); _ts.photoUrl = ''; }
  try {
    const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height)), big = document.createElement('canvas');
    big.width = Math.max(1, Math.round(bmp.width * k)); big.height = Math.max(1, Math.round(bmp.height * k));
    big.getContext('2d').drawImage(bmp, 0, 0, big.width, big.height);
    _ts.photoBlob = await new Promise((ok) => big.toBlob(ok, 'image/jpeg', 0.82));
    if (_ts.photoBlob) _ts.photoUrl = URL.createObjectURL(_ts.photoBlob);
    _ts.photoAr = Math.round((bmp.width / bmp.height) * 1000) / 1000;
  } catch { _ts.photoBlob = null; }
  _ts.photoMin = { dark: ThemeRecipe.photoMinDim(data, 'dark'), light: ThemeRecipe.photoMinDim(data, 'light') };
  if (bmp.close) bmp.close();
  return ThemeRecipe.paletteFromPixels(data, 5);
}
async function tsFromPhoto(file) {
  if (!file) return;
  const colors = await tsReadPicture(file);
  if (!colors) return;
  _ts.photoColors = colors; _ts.photoName = file.name.replace(/\.[^.]+$/, '').slice(0, 30) || 'From a photo';
  tsPhotoTheme('dark', true);
}
// "Add a photo" in the editor: the colors stay as they are, only a background picture is added
async function tsAddPhoto(file) {
  if (!file) return;
  tsRead();
  if (!(await tsReadPicture(file))) return;
  _ts.work.photo = tsPhotoState();
  tsShowEditor();
  $('ts-msg').textContent = 'The photo is the background now. Drag the preview to move it, and use Zoom and Fit to place it.';
}
// ── the photo row of the editor, and placing the picture by dragging the preview ─────────────────────────────────────────────
const TS_FITS = [['cover', 'Fill the screen'], ['contain', 'Fit inside the screen'], ['stretch', 'Stretch to the screen']];
function tsPreviewBoxCss(w) {
  if (!w.photo) return 'height:130px;width:100%';
  return _ts.shape === 'tall' ? 'aspect-ratio:9/16;height:300px;max-width:100%' : 'aspect-ratio:16/9;width:100%';
}
function tsPhotoRowHtml(w) {
  if (!w.photo) return `<button type="button" id="ts-photo-add" style="${tsBtn()}">Add a photo</button>
    <input type="file" id="ts-photo-add-file" accept="image/*" style="display:none">
    <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Use a picture as the background. It is kept on this Piazza HQ only. A theme with a photo cannot be shared.</div>`;
  const p = w.photo;
  return `<div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
      <select class="form-input" id="ts-photo-fit" style="flex:1 1 170px;max-width:230px">${tsOptions(TS_FITS, p.fit)}</select>
      <label style="flex:1 1 150px;font-size:12px;color:var(--muted)">Zoom<input type="range" id="ts-photo-zoom" min="100" max="${Math.round(ThemeRecipe.MAX_ZOOM * 100)}" value="${Math.round(p.zoom * 100)}" style="width:100%"></label>
      <label style="flex:1 1 170px;font-size:12px;color:var(--muted)">How much the photo is darkened or washed out<input type="range" id="ts-photo-dim" min="${Math.round(p.min * 100)}" max="85" value="${Math.round(p.dim * 100)}" style="width:100%"></label>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
      <button type="button" id="ts-photo-center" style="${tsBtn()}">Center the photo</button>
      <button type="button" id="ts-photo-add" style="${tsBtn()}">Change photo</button>
      <button type="button" id="ts-photo-remove" style="${tsBtn()}">Remove photo</button>
      <input type="file" id="ts-photo-add-file" accept="image/*" style="display:none"></div>
    <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Drag the preview to move the photo. The picture is kept on this Piazza HQ only. A theme with a photo cannot be shared.</div>`;
}
// How big the picture is drawn in a box of this size, in pixels (the same sums as ThemeRecipe.bgCss, so the preview and the wall agree)
function tsPhotoSize(p, W, H) {
  if (p.fit === 'stretch') return [W * p.zoom, H * p.zoom];
  const ar = p.ar > 0 ? p.ar : W / H, wide = ar > W / H;
  const base = (p.fit === 'cover') === wide ? [H * ar, H] : [W, W / ar];
  return [base[0] * p.zoom, base[1] * p.zoom];
}
function tsWireDrag() {
  const box = $('ts-preview');
  if (!box || !_ts.work.photo) return;
  box.style.cursor = 'grab'; box.style.touchAction = 'none';
  let d = null;
  box.onpointerdown = (e) => { const p = _ts.work.photo; if (!p) return; d = { sx: e.clientX, sy: e.clientY, x: p.x, y: p.y }; box.setPointerCapture(e.pointerId); box.style.cursor = 'grabbing'; };
  box.onpointermove = (e) => {
    if (!d) return;
    const p = _ts.work.photo, W = box.clientWidth, H = box.clientHeight, [iw, ih] = tsPhotoSize(p, W, H);
    // the picture slides with the finger: when it overhangs the box by N pixels, moving N pixels covers the whole 0 to 100 range
    const rx = W - iw, ry = H - ih;
    if (Math.abs(rx) > 1) p.x = Math.round(Math.max(0, Math.min(100, d.x + ((e.clientX - d.sx) / rx) * 100)));
    if (Math.abs(ry) > 1) p.y = Math.round(Math.max(0, Math.min(100, d.y + ((e.clientY - d.sy) / ry) * 100)));
    tsPreview();
  };
  box.onpointerup = box.onpointercancel = () => { d = null; box.style.cursor = 'grab'; };
}
// a darker or lighter version of the same picture's colors
function tsPhotoTheme(mood, first) {
  const out = ThemeRecipe.fromColors(_ts.photoColors, { name: (_ts.work && _ts.work.name) || _ts.photoName, mood });
  if (!out.ok) { showToast(out.error); return; }
  const keep = !first && _ts.work ? !!_ts.work.photo : true;      // a darker or lighter version keeps the person's choice about the photo
  _ts.id = null; _ts.source = 'photo'; _ts.work = tsFromRecipe(out.recipe);
  _ts.work.photo = keep && _ts.photoBlob ? tsPhotoState() : null;
  if (_ts.work.photo) { const m = _ts.photoMin[out.recipe.mood] || 0.5; _ts.work.photo.min = m; _ts.work.photo.dim = Math.max(m, 0.45); }
  tsShowEditor();
  if (first) $('ts-msg').textContent = _ts.photoBlob ? 'The colors and the background come from your picture. Change anything you like, then save. Remove the photo to keep only its colors.' : 'The colors came from your picture. Change anything you like, then save.';
}

// ── from a description (needs an AI key in Settings) ─────────────────────────────────────────────────
async function tsShowAi() {
  $('ts-title').textContent = 'Describe your theme';
  tsSetBody('<div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div>');
  let st = null;
  try { st = await apiFetch('/api/ai-assist/status'); } catch { st = null; }
  if (!st || !st.has_key) {
    tsSetBody(`<p style="font-size:13px;color:var(--muted)">To describe a theme in words, add your own AI key in Settings, under AI helper. Your key stays on this Piazza HQ.</p>
      <p style="font-size:13px;color:var(--muted)">You can also make a theme from a photo, or by choosing the colors yourself, without any key.</p>
      <button type="button" id="ts-back" style="${tsBtn()}">Back</button>`);
    return;
  }
  tsSetBody(`<p style="font-size:12.5px;color:var(--muted);margin:0 0 8px">Say what you want, for example "a cozy autumn evening with falling leaves" or "ocean at sunrise, calm". Only what you type here is sent to ${escapeHtml(st.provider_name)}, never your calendar or photos.</p>
    <textarea class="form-input" id="ts-ai-text" rows="3" maxlength="400" placeholder="A calm blue ocean at sunrise with a few bubbles rising" style="width:100%"></textarea>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" id="ts-ai-go" style="${tsBtn('main')}">Make it</button><button type="button" id="ts-back" style="${tsBtn()}">Back</button></div>
    <div id="ts-msg" style="font-size:12px;color:var(--muted);min-height:16px;margin-top:6px"></div>`);
}
async function tsAiGo() {
  const text = $('ts-ai-text').value.trim();
  const msg = $('ts-msg');
  if (!text) { msg.textContent = 'Say what the theme should look like.'; return; }
  $('ts-ai-go').disabled = true; msg.textContent = 'Designing it…';
  let r;
  try { r = await apiFetch('/api/ai-assist/theme', { method: 'POST', body: JSON.stringify({ prompt: text }) }); } catch { r = null; }
  if (!r || r.error || !r.recipe) { $('ts-ai-go').disabled = false; msg.textContent = (r && r.error) || 'The AI did not answer. Try again in a moment.'; return; }
  _ts.id = null; _ts.source = 'ai-key'; _ts.work = tsFromRecipe(r.recipe);
  tsShowEditor();
  $('ts-msg').textContent = 'Here is what the AI designed. Change anything you like, then save.';
}

// ── opening, and the clicks ──────────────────────────────────────────────────────────────────────
function openThemeStudio(ctx, start) {
  _ts = { view: 'list', id: null, work: null, ctx: ctx || null, source: null };
  $('theme-studio-overlay').classList.add('open');
  if (start === 'new') { _ts.work = tsBlank(); tsShowEditor(); } else if (start === 'ai') tsShowAi(); else tsShowList();
}
(function wireThemeStudio() {
  const overlay = $('theme-studio-overlay');
  if (!overlay) return;
  const close = () => { overlay.classList.remove('open'); if (_ts && _ts.ctx && _ts.ctx.refresh) _ts.ctx.refresh(); };
  $('ts-close-btn').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t || !_ts) return;
    const rowEl = t.closest('.ts-row'), id = rowEl ? Number(rowEl.dataset.id) : 0;
    if (t.id === 'ts-new') { _ts.id = null; _ts.source = 'hand'; _ts.work = tsBlank(); return tsShowEditor(); }
    if (t.id === 'ts-photo') return $('ts-photo-file').click();
    if (t.id === 'ts-photo-add') return $('ts-photo-add-file').click();
    if (t.id === 'ts-photo-remove') { tsRead(); _ts.work.photo = null; _ts.photoBlob = null; return tsShowEditor(); }
    if (t.id === 'ts-photo-center') { tsRead(); _ts.work.photo.x = 50; _ts.work.photo.y = 50; return tsPreview(); }
    if (t.id === 'ts-shape-wide' || t.id === 'ts-shape-tall') { tsRead(); _ts.shape = t.id === 'ts-shape-tall' ? 'tall' : 'wide'; return tsShowEditor(); }
    if (t.id === 'ts-ai') return tsShowAi();
    if (t.id === 'ts-back') { _ts.photoColors = null; return tsShowList(); }
    if (t.id === 'ts-mood-dark' || t.id === 'ts-mood-light') { tsRead(); return tsPhotoTheme(t.id === 'ts-mood-dark' ? 'dark' : 'light'); }
    if (t.id === 'ts-ai-go') return tsAiGo();
    if (t.id === 'ts-save') return tsSave(false);
    if (t.id === 'ts-save-use') return tsSave(true);
    if (t.id === 'ts-bg2-on') { tsRead(); _ts.work.bg = [_ts.work.bg[0], _ts.work.bg[1], ThemeRecipe.hex('#7a5cff')]; return tsShowEditor(); }
    if (t.id === 'ts-bg2-off') { tsRead(); _ts.work.bg = _ts.work.bg.slice(0, 2); return tsShowEditor(); }
    if (t.classList.contains('ts-use')) return tsUse(id);
    if (t.classList.contains('ts-edit')) {
      const found = (_ts.list || []).find((x) => x.id === id); if (!found) return;
      _ts.id = id; _ts.source = found.source; _ts.work = tsFromRecipe(found.recipe); return tsShowEditor();
    }
    if (t.classList.contains('ts-del')) {
      const found = (_ts.list || []).find((x) => x.id === id);
      if (!await appConfirm(`Delete the theme "${found ? found.name : ''}"? Any layout using it goes back to no theme.`)) return;
      const r = await apiFetch('/api/theme-recipes/' + id, { method: 'DELETE' });
      if (r && r.ok) { cachedDisplays = null; showToast('Theme deleted'); } else showToast('Could not delete the theme. Try again.');
      return tsShowList();
    }
  });
  overlay.addEventListener('input', (e) => { if (_ts && _ts.view === 'edit' && e.target.closest('#ts-body') && e.target.id !== 'ts-name') { tsRead(); tsPreview(); } });
  overlay.addEventListener('change', (e) => {
    if (e.target.id === 'ts-photo-file') { const f = e.target.files && e.target.files[0]; e.target.value = ''; return tsFromPhoto(f); }
    if (e.target.id === 'ts-photo-add-file') { const f = e.target.files && e.target.files[0]; e.target.value = ''; return tsAddPhoto(f); }
    if (_ts && _ts.view === 'edit' && e.target.closest('#ts-body')) { tsRead(); tsPreview(); }
  });
})();
