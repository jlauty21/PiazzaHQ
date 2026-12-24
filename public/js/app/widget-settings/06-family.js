// ── Settings of the family and list widgets ── (each: [what is drawn, what is wired]; see WS_SMALL in 05-weather.js)
const wsTitle = (id, value, hint = '') => wsField('Title', `<input class="form-input" id="${id}" value="${escapeHtml(value || '')}"${hint ? ` placeholder="${hint}"` : ''}>`);
const wsSize = (id, value, min, max) => wsSlider(id, 'Text Size', value, { min, max });
const wsRow = (id, on, html) => `<div id="${id}" style="${on ? '' : 'display:none'}">${html}</div>`;
const wsShow = (id, on) => { $(id).style.display = on ? '' : 'none'; };
const wsList = async (path) => { const r = await apiFetch(path).catch(() => []); return Array.isArray(r) ? r : []; };
// Names to tap on and off, side by side. The boxes keep their class and value for the wiring.
const wsChips = (cls, items) => `<div class="ws-chips">${items.map(([v, face, on]) => `<label class="ws-chip"><input type="checkbox" class="${cls}" value="${v}"${on ? ' checked' : ''}><span>${face}</span></label>`).join('')}</div>`;
const wsKids = (cls, kids, chosen) => wsField('Which Children', kids.length
  ? wsChips(cls, kids.map((k) => [k.id, `${k.avatar || '🙂'} ${escapeHtml(k.name)}`, !Array.isArray(chosen) || chosen.map(String).includes(String(k.id))]))
  : wsNote('No kids yet. Add them in Family, Chores.'));
// everyone ticked = no list of its own, so a child added later shows too
const wsKidsWire = (w, cls, key) => { const all = [...document.querySelectorAll('.' + cls)]; all.forEach((c) => c.addEventListener('change', () => { const on = all.filter((x) => x.checked).map((x) => x.value); w[key] = on.length === all.length ? null : on; })); };


Object.assign(WS_SMALL, {
  todo: [async (w) => {
    const [lists, projects] = await Promise.all([wsList('/api/todo-lists'), wsList('/api/todoist/projects')]);
    const linked = new Set(lists.filter((l) => l.source).map((l) => l.source + '|' + l.remote_id));
    const remote = projects.map((x) => { const g = !!x.google || String(x.id).startsWith('g:'); return { source: g ? 'google' : 'todoist', id: String(x.id), name: g ? String(x.name).replace(/^Google Tasks:\s*/, '') : String(x.name) }; }).filter((o) => !linked.has(o.source + '|' + o.id));
    window._tdRemote = remote;
    const pick = lists.length || remote.length ? `<select class="form-input" id="td-list-select"><option value="">Choose a list…</option>${lists.map((l) => `<option value="${l.id}"${Number(w.listId) === l.id ? ' selected' : ''}>${escapeHtml(l.name)}</option>`).join('')}${remote.length ? `<optgroup label="Link another list">${remote.map((o) => `<option value="new:${o.source}|${escapeHtml(o.id)}">${escapeHtml(o.name)} (${o.source === 'google' ? 'Google Tasks' : 'Todoist'})</option>`).join('')}</optgroup>` : ''}</select>` : wsNote('No lists yet. Add one in Family, To-Do.');
    return wsGroup('', wsField('Which List', pick) + wsSize('td-font-range', w.todoFontPx || 15, 8, 80) + wsSwitch('td-showdone', 'Show finished items', w.todoShowDone !== false) + wsTitle('td-title', w.todoTitle, 'The name of the list'));
  }, (w) => {
    wsOn('td-list-select', 'change', async (e) => {
      const sel = e.target, v = sel.value;
      if (!v.startsWith('new:')) { w.listId = v ? parseInt(v, 10) : null; return; }
      const cut = v.indexOf('|'), source = v.slice(4, cut), rid = v.slice(cut + 1), o = (window._tdRemote || []).find((x) => x.source === source && x.id === rid);      // from Todoist or Google Tasks, not linked yet: link it, then use it
      sel.disabled = true;
      const res = await apiFetch('/api/todo-lists', { method: 'POST', body: JSON.stringify({ name: o ? o.name : 'List', source, remote_id: rid }) }).catch((err) => ({ error: err && err.message }));
      sel.disabled = false;
      if (!res || res.error) { sel.value = ''; showToast('❌ ' + ((res && res.error) || 'Could not link that list.')); return; }
      const opt = new Option(res.name, String(res.id)); sel.insertBefore(opt, sel.options[1] || null);
      const gone = [...sel.options].find((x) => x.value === v); if (gone) gone.remove();
      sel.value = String(res.id); w.listId = res.id;
      autoSaveLayout();      // the answer came after the panel's own auto-save had looked
      showToast(`Linked "${res.name}" ✓`);
    });
    wsOn('td-title', 'input', (e) => { w.todoTitle = e.target.value; }); wsRange('td-font-range', (v) => { w.todoFontPx = v; }); wsFlips(w, { 'td-showdone': 'todoShowDone' });
  }],
  shoppinglist: [async (w) => {
    const lists = await wsList('/api/shopping-lists'), cur = lists.find((l) => l.id === Number(w.shoppingListId)) || lists[0];
    return wsGroup('', (lists.length ? wsSelect('sl-list-select', 'Which List', lists.map((l) => [String(l.id), escapeHtml(l.name)]), String(cur.id)) + wsNote('Add more lists in Family, Shopping.') : '')
      + wsSize('sl-font-range', w.shoppingFontPx || 15, 8, 80) + wsSwitch('sl-autofit', 'Shrink a long list to fit', w.shoppingAutoFit !== false) + wsSwitch('sl-showdone', 'Show checked-off items', w.shoppingShowDone !== false) + wsTitle('sl-title', w.shoppingTitle || 'Shopping List'));
  }, (w) => { wsOn('sl-list-select', 'change', (e) => { w.shoppingListId = parseInt(e.target.value, 10); }); wsOn('sl-title', 'input', (e) => { w.shoppingTitle = e.target.value; }); wsRange('sl-font-range', (v) => { w.shoppingFontPx = v; }); wsFlips(w, { 'sl-showdone': 'shoppingShowDone', 'sl-autofit': 'shoppingAutoFit' }); }],
  chorechart: [async (w) => wsGroup('', wsKids('cc-kid-pick', await wsList('/api/kids'), w.choreKidIds) + wsSize('cc-font-range', w.choreFontPx || 15, 8, 80))
      + wsGroup('Show', wsSwitch('cc-showdone', 'Finished chores', w.choreShowDone !== false) + wsSwitch('cc-showstickers', 'Stickers saved up', w.choreShowStickers !== false) + wsSwitch('cc-showbonus', 'Bonus chores', w.choreShowBonus, { help: 'A strip below the chart, for anyone to claim' }))
      + wsGroup('', wsTitle('cc-title', w.choreTitle || 'Daily Chore Chart')),
    (w) => { wsKidsWire(w, 'cc-kid-pick', 'choreKidIds'); wsOn('cc-title', 'input', (e) => { w.choreTitle = e.target.value; }); wsRange('cc-font-range', (v) => { w.choreFontPx = v; }); wsFlips(w, { 'cc-showdone': 'choreShowDone', 'cc-showstickers': 'choreShowStickers', 'cc-showbonus': 'choreShowBonus' }); }],
  chorelb: [async (w) => wsGroup('', wsSeg('lb-rankby', 'Rank By', [['streak', 'Days in a row'], ['weekly', 'Chores this week']], w.lbRankBy || 'streak') + wsKids('lb-kid-pick', await wsList('/api/kids'), w.lbKidIds) + wsSize('lb-font-range', w.lbFontPx || 15, 8, 80) + wsTitle('lb-title', w.lbTitle || 'Chore Leaderboard')),
    (w) => { wsPicks(w, { 'lb-rankby': 'lbRankBy' }); wsKidsWire(w, 'lb-kid-pick', 'lbKidIds'); wsOn('lb-title', 'input', (e) => { w.lbTitle = e.target.value; }); wsRange('lb-font-range', (v) => { w.lbFontPx = v; }); }],
  reminders: [(w) => wsGroup('', wsTiles('rem-style-select', 'Style', WS_REMINDERS, w.remStyle || 'banner') + wsSize('rem-font-range', w.remFontPx || 22, 12, 60) + '<div class="settings-row"><button class="btn ws-wide" id="rem-manage-btn" type="button">Add or change reminders</button></div>'),
    (w) => { wsPicks(w, { 'rem-style-select': 'remStyle' }); wsRange('rem-font-range', (v) => { w.remFontPx = v; }); wsOn('rem-manage-btn', 'click', openManageRemindersModal); }],
  tasks: [(w) => { const pct = Math.round((w.taskFontScale || 1) * 100); return wsGroup('', wsField('Project', '<select class="form-input" id="tasks-project-select"><option value="">Loading projects…</option></select>') + wsSlider('task-font-scale', 'Text Size', pct, { min: 50, max: 250, step: 5, text: pct + '%', valId: 'task-font-scale-val' })); },
    (w) => { populateTasksProjectDropdown(w); wsOn('task-font-scale', 'input', (e) => { w.taskFontScale = parseInt(e.target.value, 10) / 100; $('task-font-scale-val').textContent = e.target.value + '%'; }); }],
  tasksCombined: [(w) => wsGroup('', wsField('Projects to Include', `<div id="tc-project-list">${wsNote('Loading projects…')}</div>`) + wsSize('tc-font-range', w.tcFontPx || 14, 8, 56) + wsSwitch('tc-show-due', 'Show Due Date', w.tcShowDue !== false) + wsSeg('tc-align-select', 'Place in the box', [['top', 'Top'], ['center', 'Center'], ['bottom', 'Bottom']], w.tcAlign || 'top')),
    (w) => { populateTasksCombinedProjectList(w); wsPicks(w, { 'tc-align-select': 'tcAlign' }); wsRange('tc-font-range', (v) => { w.tcFontPx = v; }); wsFlips(w, { 'tc-show-due': 'tcShowDue' }); }],
  messageboard: [(w) => { const max = Number.isFinite(w.mbMaxNotes) && w.mbMaxNotes > 0 ? w.mbMaxNotes : 8; return wsGroup('', wsSize('mb-font-range', w.mbFontPx || 14, 10, 40) + wsSlider('mb-max-range', 'Notes to show', max, { min: 1, max: 20, text: max }) + wsSwitch('mb-show-author', 'Who wrote it', w.mbShowAuthor !== false) + wsSwitch('mb-show-time', 'When', w.mbShowTime !== false)); },
    (w) => { wsRange('mb-font-range', (v) => { w.mbFontPx = v; }); wsRange('mb-max-range', (v) => { w.mbMaxNotes = v; }, String); wsFlips(w, { 'mb-show-author': 'mbShowAuthor', 'mb-show-time': 'mbShowTime' }); }],
  mealplan: [async (w) => {
    const home = mpParseSlots(((await apiFetch('/api/settings').catch(() => null)) || {}).mealplan_slots), on = Array.isArray(w.mpSlots) && w.mpSlots.length ? w.mpSlots : home, days = Math.max(3, Math.min(14, Number(w.mpDays) || 7));
    return wsGroup('', wsField('Meals', wsChips('mp-slot-cb', MP_SLOTS.map((s) => [s, MP_SLOT_NAME[s], on.includes(s)]))) + wsSlider('mp-days-range', 'Days to Show', days, { min: 3, max: 14, text: days }) + wsSize('mp-font-range', w.mpFontPx || 15, 10, 36) + wsSwitch('mp-hide-empty', 'Hide unplanned meals', w.mpHideEmpty));
  }, (w) => {
    wsRange('mp-days-range', (v) => { w.mpDays = v; }, String); wsRange('mp-font-range', (v) => { w.mpFontPx = v; }); wsFlips(w, { 'mp-hide-empty': 'mpHideEmpty' });
    document.querySelectorAll('.mp-slot-cb').forEach((cb) => cb.addEventListener('change', async () => {
      if (!document.querySelector('.mp-slot-cb:checked')) cb.checked = true;      // one meal at least
      const picked = [...document.querySelectorAll('.mp-slot-cb:checked')].map((x) => x.value), home = mpParseSlots(((await apiFetch('/api/settings').catch(() => null)) || {}).mealplan_slots);
      if (picked.length === home.length && picked.every((x) => home.includes(x))) delete w.mpSlots; else w.mpSlots = picked;      // the same as the household: follow it
      rebuildCanvas(); autoSaveLayout();
    }));
  }],
  recipe: [async (w) => {
    const list = await wsList('/api/recipes'), chosen = w.rcMode === 'chosen', slot = ['breakfast', 'lunch', 'dinner'].includes(w.rcSlot) ? w.rcSlot : 'dinner', show = ['ingredients', 'steps', 'both'].includes(w.rcShow) ? w.rcShow : 'ingredients';
    return wsGroup('', wsSeg('rcw-mode', 'Which recipe', [['tonight', "Today's meal"], ['chosen', 'One I pick']], chosen ? 'chosen' : 'tonight')
      + wsRow('rcw-slot-row', !chosen, wsSeg('rcw-slot', 'Which meal', MP_SLOTS.map((s) => [s, MP_SLOT_NAME[s]]), slot) + wsNote('Shows the recipe linked to that meal in the meal plan.'))
      + wsRow('rcw-recipe-row', chosen, wsSelect('rcw-recipe', 'Recipe', [['', 'Choose a recipe…'], ...list.map((r) => [String(r.id), escapeHtml(r.title)])], String(w.rcId || '')))
      + wsSeg('rcw-show', 'Show', [['ingredients', 'Ingredients'], ['steps', 'Steps'], ['both', 'Both']], show) + wsSwitch('rcw-photo', 'Picture', w.rcShowPhoto !== false) + wsSize('rcw-font-range', w.rcFontPx || 15, 10, 40));
  }, (w) => {
    wsOn('rcw-mode', 'change', (e) => { w.rcMode = e.target.value; wsShow('rcw-slot-row', w.rcMode === 'tonight'); wsShow('rcw-recipe-row', w.rcMode === 'chosen'); });
    wsPicks(w, { 'rcw-slot': 'rcSlot', 'rcw-show': 'rcShow' }); wsFlips(w, { 'rcw-photo': 'rcShowPhoto' }); wsOn('rcw-recipe', 'change', (e) => { w.rcId = Number(e.target.value) || 0; }); wsRange('rcw-font-range', (v) => { w.rcFontPx = v; });
  }],
  kiddrawing: [(w) => { const s = Number(w.kdSeconds) || 15; return wsGroup('', wsNote('The newest drawing a kid sent to the wall, or the ones they picked to take turns.') + wsSeg('kd-fit', 'Picture fit', [['contain', 'Show all of it'], ['cover', 'Fill the widget']], w.kdFit === 'cover' ? 'cover' : 'contain') + wsSwitch('kd-caption', 'Who drew it and when', w.kdCaption !== false) + wsField('Seconds for each drawing', `<input class="form-input" id="kd-secs" type="number" min="3" max="600" value="${s}">`)); },
    (w) => { wsPicks(w, { 'kd-fit': 'kdFit' }); wsFlips(w, { 'kd-caption': 'kdCaption' }); wsOn('kd-secs', 'change', (e) => { w.kdSeconds = Math.max(3, Math.min(600, parseInt(e.target.value, 10) || 15)); }); }],
  whiteboard: [async (w) => {
    const b = await apiFetch('/api/boards/' + encodeURIComponent(wbBoardIdApp(w))).catch(() => null), kept = b && typeof b.background === 'string' ? b.background : 'white', bg = WS_BOARDS.some(([v]) => v === kept) ? kept : 'custom', mode = ['daily', 'hours'].includes(w.wbAutoClear) ? w.wbAutoClear : 'never';
    return wsGroup('', wsTiles('wb-bg', 'Background', bg === 'custom' ? [...WS_BOARDS, ['custom', 'Set on the board', wsPic(wsText(32, 29, 20, '…', 'text-anchor="middle"'))]] : WS_BOARDS, bg)
        + wsSeg('wb-border', 'Border', [['auto', 'Automatic'], ['on', 'Always'], ['off', 'None']], ['on', 'off'].includes(w.wbBorder) ? w.wbBorder : 'auto')
        + wsSeg('wb-toolbar', 'Toolbar', [['touch', 'When touched'], ['always', 'Always']], w.wbToolbar === 'always' ? 'always' : 'touch'))
      + wsGroup('Clear the board by itself', wsSeg('wb-auto', 'When', [['never', 'Never'], ['daily', 'Every day'], ['hours', 'When not used']], mode)
        + wsRow('wb-time-row', mode === 'daily', wsField('Time', `<input class="form-input" id="wb-time" type="time" value="${escapeHtml(w.wbAutoTime || '03:00')}">`))
        + wsRow('wb-hours-row', mode === 'hours', wsField('Hours without drawing', `<input class="form-input" id="wb-hours" type="number" min="1" max="720" value="${Number(w.wbAutoHours) || 12}">`)))
      + wsMore('Sharing, mouse and view only', wsField('Board name', `<input class="form-input" id="wb-board" type="text" maxlength="40" placeholder="Just this widget" value="${escapeHtml(w.wbBoard || '')}">`) + wsNote('Whiteboards with the same name share one drawing.')
        + wsSwitch('wb-ro', 'Only show it, no drawing here', w.wbReadOnly) + wsSwitch('wb-cursor', 'Show the mouse pointer', w.wbCursor, { help: 'For a screen used with a mouse. Ctrl+Z undoes, the wheel changes the pen size.' }));
  }, (w) => {
    wsOn('wb-board', 'change', (e) => { w.wbBoard = e.target.value.trim(); }); wsPicks(w, { 'wb-toolbar': 'wbToolbar' }); wsFlips(w, { 'wb-ro': 'wbReadOnly' });
    wsOn('wb-border', 'change', (e) => { if (e.target.value === 'auto') delete w.wbBorder; else w.wbBorder = e.target.value; });
    wsOn('wb-bg', 'change', async (e) => {      // kept with the board, so it is saved there at once
      if (e.target.value === 'custom') return;
      const r = await apiFetch('/api/boards/' + encodeURIComponent(wbBoardIdApp(w)), { method: 'PUT', body: JSON.stringify({ background: e.target.value }) });
      if (r && r.error) showToast(r.error);
    });
    wsOn('wb-auto', 'change', (e) => { w.wbAutoClear = e.target.value; wsShow('wb-time-row', w.wbAutoClear === 'daily'); wsShow('wb-hours-row', w.wbAutoClear === 'hours'); });
    wsOn('wb-time', 'change', (e) => { w.wbAutoTime = e.target.value || '03:00'; }); wsOn('wb-hours', 'change', (e) => { w.wbAutoHours = Math.max(1, Math.min(720, parseInt(e.target.value, 10) || 12)); });
    wsOn('wb-cursor', 'change', (e) => { if (e.target.checked) w.wbCursor = true; else delete w.wbCursor; });
  }],
});
