// New layout wizard (control app): name it, pick a look (a ready-made theme, one of your own, or make one), pick Cards or Freeform, pick the widgets. Then the layout is made
// with the ordinary routes (POST /api/displays, PUT /api/layouts/:orientation, POST /api/displays/:id/theme), so every limit and rule they have still applies. Where each widget
// goes comes from POST /api/layout-wizard/plan (src/layout-wizard.js). Opened from the Layout tab (Editor and Profiles). It replaces the old Templates tab: the ready-made
// themes are in step 2, and every widget can be changed afterwards in the editor.
const NLW_WIDGETS = [
  ['daycard', phqWidgetIco('daycard'), 'Day card', 'Date, big clock and today\'s events'], ['clock', phqIco('clock'), 'Clock', ''], ['date', phqIco('calday'), 'Date', ''], ['datetime', phqIco('alarm'), 'Date and time', ''],
  ['minical', phqIco('cal'), 'Month calendar', ''], ['upcoming', phqWidgetIco('upcoming'), 'Upcoming events', ''], ['today', phqWidgetIco('today'), 'Today\'s events', ''], ['agenda', phqWidgetIco('agenda'), 'Agenda', 'The coming days'],
  ['weatherCurrent', phqIco('partly'), 'Weather now', ''], ['weatherForecast', phqIco('rain'), 'Weather forecast', ''], ['weatherHourly', phqIco('timer'), 'Hourly weather', ''],
  ['shoppinglist', phqIco('cart'), 'Shopping list', ''], ['messageboard', phqIco('chat'), 'Message board', ''], ['mealplan', phqIco('plate'), 'Meal plan', ''], ['chorechart', phqIco('check'), 'Chore chart', ''],
  ['photo', phqIco('photo'), 'Photos', 'A slideshow'], ['moonphase', phqIco('moon'), 'Moon phase', ''], ['dailyquote', phqIco('quote'), 'Quote of the day', ''], ['text', phqIco('text'), 'A line of text', ''],
];
const NLW_NEEDS = { shoppinglist: 'shopping_enabled', messageboard: 'messageboard_enabled', mealplan: 'mealplan_enabled' };      // switched on in Settings first
const NLW_DEFAULTS = { cards: ['daycard', 'minical', 'weatherCurrent', 'photo'], freeform: ['datetime', 'minical', 'weatherCurrent'] };
const NLW_MAX = 14;
let _nlw = null;      // { step, name, theme, themeName, style, widgets: [], touched, settings, busy }

const nlwBtn = (kind) => (kind === 'main'
  ? 'background:var(--accent);border:none;border-radius:10px;color:#fff;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer'
  : 'background:var(--card);color:var(--text);border:1px solid var(--border);border-radius:10px;padding:10px 18px;font-size:14px;cursor:pointer');

async function openLayoutWizard() {
  _nlw = { step: 1, name: '', theme: '', themeName: 'No theme', style: 'cards', widgets: [], touched: false, settings: {}, busy: false };
  try { _nlw.settings = await apiFetch('/api/settings'); } catch { _nlw.settings = {}; }
  $('layout-wizard-overlay').classList.add('open');
  nlwDraw();
}
const nlwClose = () => $('layout-wizard-overlay').classList.remove('open');

function nlwSteps() {
  const names = ['Name', 'Look', 'Style', 'Widgets'];
  return `<div style="display:flex;gap:6px;margin:0 0 14px">${names.map((n, i) => `<div style="flex:1;text-align:center;font-size:11px;padding:6px 0;border-radius:8px;border:1px solid ${i + 1 === _nlw.step ? 'var(--accent)' : 'var(--border)'};color:${i + 1 <= _nlw.step ? 'var(--text)' : 'var(--muted)'};background:${i + 1 === _nlw.step ? 'rgba(127,127,127,0.12)' : 'transparent'}">${i + 1}. ${n}</div>`).join('')}</div>`;
}
function nlwDraw() {
  const n = _nlw, body = $('nlw-body');
  const nav = (next, nextLabel) => `<div style="display:flex;gap:8px;justify-content:space-between;margin-top:16px">
      ${n.step > 1 ? `<button type="button" id="nlw-back" style="${nlwBtn()}">Back</button>` : '<span></span>'}
      <button type="button" id="${next}" style="${nlwBtn('main')}"${n.busy ? ' disabled' : ''}>${nextLabel}</button></div>
    <div id="nlw-msg" style="font-size:12px;color:var(--muted);min-height:16px;margin-top:8px"></div>`;
  if (n.step === 1) {
    body.innerHTML = nlwSteps() + `<p style="font-size:13px;color:var(--muted);margin:0 0 10px">Give the new layout a name. You can change everything about it afterwards.</p>
      <input class="form-input" id="nlw-name" maxlength="40" value="${escapeHtml(n.name)}" placeholder="Kitchen, Hallway, Family Hub" autocomplete="off">` + nav('nlw-next', 'Next');
    setTimeout(() => { const i = $('nlw-name'); if (i) i.focus(); }, 50);
  } else if (n.step === 2) {
    body.innerHTML = nlwSteps() + `<p style="font-size:13px;color:var(--muted);margin:0 0 10px">Pick a look for the layout, or make your own. A theme is the background, the colors and the falling shapes.</p>
      <div id="nlw-themes" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-height:300px;overflow-y:auto;grid-auto-rows:max-content;padding-bottom:4px"><div style="grid-column:1/-1;color:var(--muted);font-size:13px">Loading…</div></div>
      <button type="button" id="nlw-make-theme" style="${nlwBtn()};margin-top:10px">${phqIco('spark')} Make my own theme</button>` + nav('nlw-next', 'Next');
    nlwThemes();
  } else if (n.step === 3) {
    const card = (key, title, text, art) => `<div class="nlw-style" data-style="${key}" style="flex:1 1 200px;border:2px solid ${n.style === key ? 'var(--accent)' : 'var(--border)'};border-radius:14px;padding:12px;cursor:pointer;background:var(--card)">${art}<div style="font-size:14px;font-weight:600;margin-top:8px">${title}</div><div style="font-size:12px;color:var(--muted);margin-top:2px;line-height:1.4">${text}</div></div>`;
    const box = (x, y, w, h, round) => `<div style="position:absolute;left:${x}%;top:${y}%;width:${w}%;height:${h}%;background:rgba(127,127,127,${round ? 0.5 : 0.35});border-radius:${round ? 6 : 2}px"></div>`;
    const cardsArt = `<div style="position:relative;height:70px;background:rgba(127,127,127,0.12);border-radius:8px">${box(3, 6, 30, 42, true)}${box(36, 6, 30, 42, true)}${box(69, 6, 28, 42, true)}${box(3, 54, 62, 38, true)}${box(69, 54, 28, 38, true)}</div>`;
    const freeArt = `<div style="position:relative;height:70px;background:rgba(127,127,127,0.12);border-radius:8px">${box(6, 10, 26, 30, false)}${box(40, 22, 34, 44, false)}${box(10, 58, 22, 30, false)}${box(78, 8, 16, 34, false)}${box(78, 56, 14, 30, false)}</div>`;
    body.innerHTML = nlwSteps() + `<p style="font-size:13px;color:var(--muted);margin:0 0 10px">How should the widgets be arranged?</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap">
        ${card('cards', 'Cards', 'Rounded cards on a tidy grid, with even gaps. They snap into place when you move them.', cardsArt)}
        ${card('freeform', 'Freeform', 'Plain widgets that you can put anywhere and any size. Nothing snaps.', freeArt)}
      </div>` + nav('nlw-next', 'Next');
  } else {
    if (!n.touched) { n.widgets = NLW_DEFAULTS[n.style].slice(); }
    const on = (key) => n.widgets.includes(key);
    const avail = NLW_WIDGETS.filter(([k]) => !NLW_NEEDS[k] || String(n.settings[NLW_NEEDS[k]]) === '1');
    const hidden = NLW_WIDGETS.length - avail.length;
    body.innerHTML = nlwSteps() + `<p style="font-size:13px;color:var(--muted);margin:0 0 10px">Pick the widgets to show. They are placed for you, and you can move, resize or add more in the editor.</p>
      <div id="nlw-widgets" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;max-height:320px;overflow-y:auto;grid-auto-rows:max-content;padding-bottom:4px">
        ${avail.map(([key, emoji, name, hint]) => `<div class="nlw-widget" data-type="${key}" style="display:flex;gap:8px;align-items:center;border:2px solid ${on(key) ? 'var(--accent)' : 'var(--border)'};border-radius:10px;padding:8px 10px;cursor:pointer;background:var(--card)"><span style="font-size:20px">${emoji}</span><span style="min-width:0"><span style="display:block;font-size:13px;font-weight:600">${escapeHtml(name)}</span>${hint ? `<span style="display:block;font-size:11px;color:var(--muted);line-height:1.3">${escapeHtml(hint)}</span>` : ''}</span></div>`).join('')}
      </div>
      <div style="font-size:12px;color:var(--muted);margin-top:8px" id="nlw-count">${n.widgets.length} of up to ${NLW_MAX} picked.${hidden ? ' The shopping list, message board and meal plan show up here once you turn them on in Settings.' : ''}</div>` + nav('nlw-create', n.busy ? 'Making it…' : 'Create layout');
  }
}
async function nlwThemes() {
  const n = _nlw, grid = $('nlw-themes');
  let list = [], mine = [];
  try { list = await apiFetch('/api/templates'); } catch { list = []; }
  try { mine = await apiFetch('/api/theme-recipes'); } catch { mine = []; }
  if (!grid || !_nlw || _nlw.step !== 2) return;
  const tile = (id, name, swatch, emoji) => `<div class="nlw-theme" data-theme="${escapeHtml(id)}" data-name="${escapeHtml(name)}" style="border:2px solid ${id === n.theme ? 'var(--accent)' : 'var(--border)'};border-radius:12px;overflow:hidden;cursor:pointer;background:var(--card)">
      <div style="height:52px;background:${swatch};display:flex;align-items:center;justify-content:center;font-size:22px">${emoji}</div><div style="padding:6px 4px;text-align:center;font-size:11px">${escapeHtml(name)}</div></div>`;
  const mineHtml = (Array.isArray(mine) && mine.length)
    ? `<div style="grid-column:1/-1;font-size:12px;font-weight:600;color:var(--muted)">My themes</div>` + mine.map((t) => tile('recipe:' + t.id, t.name, ThemeRecipe.swatchCss(t.recipe), t.source === 'photo' ? phqIco('photo') : t.source === 'library' ? phqIco('globe') : t.source === 'ai' || t.source === 'ai-key' ? phqIco('spark') : phqIco('palette'))).join('')
      + `<div style="grid-column:1/-1;font-size:12px;font-weight:600;color:var(--muted)">Ready-made</div>` : '';
  grid.innerHTML = mineHtml + tile('', 'No theme', '#0a0e1a', phqIco('ban')) + (Array.isArray(list) ? list : []).filter((t) => !THEME_PICKER_SKIP.has(t.id)).map((t) => tile(t.id, t.name, TEMPLATE_SWATCH[t.id] || '#222', TEMPLATE_EMOJI[t.id] || '')).join('');
}

async function nlwCreate() {
  const n = _nlw, msg = $('nlw-msg');
  if (n.busy) return;
  if (!n.widgets.length) { msg.textContent = 'Pick at least one widget.'; return; }
  n.busy = true; nlwDraw();
  const fail = (m) => { n.busy = false; nlwDraw(); if ($('nlw-msg')) $('nlw-msg').textContent = m; };
  let plan;
  try { plan = await apiFetch('/api/layout-wizard/plan', { method: 'POST', body: JSON.stringify({ style: n.style, widgets: n.widgets }) }); } catch { plan = null; }
  if (!plan || plan.error || !plan.landscape) return fail((plan && plan.error) || 'Could not make the layout. Try again.');
  let made;
  try { made = await apiFetch('/api/displays', { method: 'POST', body: JSON.stringify({ name: n.name }) }); } catch { made = null; }
  if (!made || made.error || !made.id) return fail((made && made.error) || 'Could not make the layout. Try again.');
  for (const o of ['landscape', 'portrait']) {
    let r; try { r = await apiFetch(`/api/layouts/${o}?display=${encodeURIComponent(made.slug)}`, { method: 'PUT', body: JSON.stringify({ widgets: plan[o] }) }); } catch { r = null; }
    if (!r || r.error) return fail((r && r.error) || 'The layout was made, but its widgets could not be saved. Open it in the editor to fill it.');
  }
  if (n.theme) {
    let r; try { r = await apiFetch(`/api/displays/${made.id}/theme`, { method: 'POST', body: JSON.stringify({ theme: n.theme, matchCalendar: false }) }); } catch { r = null; }
    if (!r || r.error) showToast('The layout was made, but the theme could not be set. Pick it with Theme…');
  }
  cachedDisplays = null;
  nlwClose();
  showToast(plan.skipped && plan.skipped.length ? `“${n.name}” is ready. Some widgets did not fit and were left out.` : `“${n.name}” is ready.`);
  currentDisplaySlug = made.slug; localStorage.setItem('lastEditedDisplay', made.slug);
  layoutSubTab = 'editor';
  document.querySelector('.tab[data-tab="layout"]').click();      // the wizard can be opened from the Screens page too
}

(function wireLayoutWizard() {
  const overlay = $('layout-wizard-overlay');
  if (!overlay) return;
  $('nlw-close-btn').addEventListener('click', nlwClose);
  overlay.addEventListener('click', async (e) => {
    if (e.target === overlay) return nlwClose();
    const n = _nlw; if (!n) return;
    const t = e.target.closest('button, .nlw-theme, .nlw-style, .nlw-widget');
    if (!t) return;
    if (t.id === 'nlw-back') { n.step = Math.max(1, n.step - 1); return nlwDraw(); }
    if (t.id === 'nlw-next') {
      if (n.step === 1) {
        const name = ($('nlw-name').value || '').trim();
        if (!name) { $('nlw-msg').textContent = 'Give the layout a name.'; return; }
        let list = []; try { list = await getDisplaysList(true); } catch { list = []; }
        if (list.some((d) => String(d.name || '').trim().toLowerCase() === name.toLowerCase())) { $('nlw-msg').textContent = 'There is already a layout with that name. Pick a different name.'; return; }
        n.name = name;
      }
      n.step = Math.min(4, n.step + 1); return nlwDraw();
    }
    if (t.id === 'nlw-create') return nlwCreate();
    if (t.id === 'nlw-make-theme') {
      return openThemeStudio({ pick: (id, name) => { n.theme = id; n.themeName = name || ''; }, refresh: () => { if (_nlw && _nlw.step === 2) nlwDraw(); } }, 'new');
    }
    if (t.classList.contains('nlw-theme')) { n.theme = t.dataset.theme; n.themeName = t.dataset.name; return nlwThemes(); }
    if (t.classList.contains('nlw-style')) {
      if (n.style !== t.dataset.style) { n.style = t.dataset.style; n.touched = false; }
      return nlwDraw();
    }
    if (t.classList.contains('nlw-widget')) {
      const k = t.dataset.type, i = n.widgets.indexOf(k);
      if (i >= 0) n.widgets.splice(i, 1);
      else if (n.widgets.length >= NLW_MAX) { showToast(`Up to ${NLW_MAX} widgets for a new layout. You can add more in the editor.`); return; }
      else n.widgets.push(k);
      n.touched = true;
      return nlwDraw();
    }
  });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'nlw-name') { e.preventDefault(); $('nlw-next').click(); } });
  // the "New layout" buttons in the Editor and in Profiles are drawn again with each visit, so they are found when clicked
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#layout-new-btn, #profile-new-btn')) openLayoutWizard(); });
})();
