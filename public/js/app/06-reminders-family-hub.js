// ── Reminders, as a Family Hub tab ──────────────────────────────────────────
// Reminders are household-shared data (same as Chores/To-Do/Shopping), not
// something that should only be reachable through a specific widget's
// settings — if someone never adds a Reminders widget to a layout, or
// removes the one they had, they'd otherwise lose easy access to manage
// reminders at all even though the data (and the calendar-grid badges,
// Agenda rows, and Daily Briefing email that all read from it) is still
// very much alive. This reuses the EXACT SAME list/form/save/delete
// functions the widget-settings modal uses — just points them at this
// tab's own container (via _mrBodyId) instead of the modal's, so there's
// only ever one implementation of the actual CRUD logic to keep correct.
async function renderRemindersFamilyTab() {
  const content = familyBody();
  content.innerHTML = `
    <div style="padding:4px 0 14px">
      <div id="family-reminders-body"></div>
    </div>
  `;
  _mrBodyId = 'family-reminders-body';
  await renderManageRemindersListView();
}

// ── Family Hub · Board sub-tab ────────────────────────────────────────────
// The companion-app side of the Family Message Board widget. A compose box +
// the current list of notes, ✕ to clear and 📌 to pin — same data and
// endpoints (/api/messages) the wall widget uses; the display picks up every
// change over the 'messages' SSE topic. Gated by messageboard_enabled.
const MESSAGEBOARD_NAME_KEY = 'messageboard_name';
function mbBoardTimeAgo(createdAt) {
  if (!createdAt) return '';
  const t = Date.parse(String(createdAt).replace(' ', 'T') + 'Z');
  if (!Number.isFinite(t)) return '';
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.round(days / 7)}w ago`;
}
function mbBoardNoteColor(m) {
  if (m && m.author_profile_id != null) {
    const p = (PROFILES || []).find(x => Number(x.id) === Number(m.author_profile_id));
    if (p && p.color) return p.color;
  }
  return (m && m.color) || '#4A90D9';
}
const MESSAGEBOARD_PROFILE_KEY = 'messageboard_profile_id';
function mbSavedProfileChoice() {
  try { return localStorage.getItem(MESSAGEBOARD_PROFILE_KEY) || ''; } catch { return ''; }
}
async function renderBoardFamilyTab() {
  const content = familyBody();
  let notes = [];
  try { notes = await apiFetch('/api/messages'); } catch {}
  if (!Array.isArray(notes)) notes = [];
  const cards = notes.map(m => {
    const color = mbBoardNoteColor(m);
    const p = m.author_profile_id != null ? (PROFILES || []).find(x => Number(x.id) === Number(m.author_profile_id)) : null;
    const who = p
      ? `${profileAvatarHtml(p, 16)}<span style="font-weight:700;color:var(--text)">${escapeHtml(p.name)}</span>`
      : (m.author ? `<span style="font-weight:700;color:var(--text)">${escapeHtml(m.author)}</span>` : '');
    return `
      <div class="settings-card" style="display:flex;gap:10px;padding:10px 12px;border-left:4px solid ${color}${m.pinned ? ';background:rgba(232,184,74,0.08)' : ''}" data-msg-id="${m.id}" data-pinned="${m.pinned ? 1 : 0}">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;font-size:11px;color:var(--muted)">
            ${who}
            <span>${escapeHtml(mbBoardTimeAgo(m.created_at))}</span>
          </div>
          <div style="font-size:14px;color:var(--text);white-space:pre-wrap;word-break:break-word">${escapeHtml(m.text)}</div>
        </div>
        <button type="button" class="icon-btn small mb-pin-btn" data-msg-id="${m.id}" title="${m.pinned ? 'Unpin' : 'Pin'}" style="opacity:${m.pinned ? '1' : '0.5'}">${phqIco('tack')}</button>
        <button type="button" class="icon-btn del small mb-del-btn" data-msg-id="${m.id}" title="Remove">✕</button>
      </div>`;
  }).join('');
  // When profiles exist, let the poster say who it's from — defaults to the
  // active profile, else the last choice on this device, else the first.
  let posterRow = '';
  if ((PROFILES || []).length) {
    const def = (activeProfile && String(activeProfile.id)) || mbSavedProfileChoice() || String(PROFILES[0].id);
    posterRow = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
        <span style="font-size:12px;color:var(--muted);flex-shrink:0">Posting as</span>
        <select class="form-input" id="mb-poster" style="width:auto;padding:6px 8px;font-size:13px">
          ${PROFILES.map(p => `<option value="${p.id}" ${String(p.id) === def ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
          <option value="__other__">Someone else…</option>
        </select>
      </div>`;
  }
  content.innerHTML = `
    <div style="padding:4px 0 14px">
      ${posterRow}
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <textarea class="form-input" id="mb-compose" rows="2" maxlength="280" placeholder="Leave a note for the family…" style="flex:1;resize:none;font-family:inherit"></textarea>
        <button type="button" id="mb-post-btn" style="background:var(--accent);border:none;border-radius:10px;padding:0 16px;color:#fff;font-size:14px;font-weight:600;cursor:pointer;flex-shrink:0">Post</button>
      </div>
      <div id="mb-notes" style="display:flex;flex-direction:column;gap:6px">
        ${cards || '<div class="empty-state"><div class="emoji">' + phqIco('list') + '</div><p>No messages yet.</p></div>'}
      </div>
      <p style="font-size:11px;color:var(--muted);margin-top:14px">Notes show on any wall display with a Message Board widget, and clear for everyone. Pinned notes stay put and skip the auto-clear.</p>
    </div>
  `;
  wireBoardFamilyTab();
}
function wireBoardFamilyTab() {
  const post = async () => {
    const ta = $('mb-compose');
    const btn = $('mb-post-btn');
    const text = (ta.value || '').trim();
    if (!text) return;
    // Author: from the "Posting as" picker when profiles exist (remembered
    // per device), else the active profile, else a one-time name prompt.
    let author = '', authorProfileId = null, color;
    const poster = $('mb-poster');
    if (poster && poster.value && poster.value !== '__other__') {
      const p = profileById(poster.value);
      if (p) { author = p.name || ''; authorProfileId = p.id; color = p.color || undefined; }
      try { localStorage.setItem(MESSAGEBOARD_PROFILE_KEY, String(poster.value)); } catch {}
    } else if (poster && poster.value === '__other__') {
      let saved = (await appPrompt('Name for this note:') || '').trim();
      author = saved;
    } else if (activeProfile) {
      author = activeProfile.name || '';
      authorProfileId = activeProfile.id;
      color = activeProfile.color || undefined;
    } else {
      let saved = '';
      try { saved = localStorage.getItem(MESSAGEBOARD_NAME_KEY) || ''; } catch {}
      if (!saved) {
        saved = (await appPrompt('Your name (shown on notes you post):') || '').trim();
        if (saved) { try { localStorage.setItem(MESSAGEBOARD_NAME_KEY, saved); } catch {} }
      }
      author = saved;
    }
    btn.disabled = true; btn.textContent = 'Posting…';
    try {
      const r = await apiFetch('/api/messages', { method: 'POST', body: JSON.stringify({ text, author, author_profile_id: authorProfileId, color }) });
      if (r && r.error) { showToast('❌ ' + r.error); return; }
      ta.value = '';
      renderBoardFamilyTab();
    } catch {
      showToast('❌ Could not post — try again');
    } finally {
      btn.disabled = false; btn.textContent = 'Post';
    }
  };
  if ($('mb-post-btn')) $('mb-post-btn').addEventListener('click', post);
  if ($('mb-compose')) $('mb-compose').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); post(); }
  });
  document.querySelectorAll('.mb-del-btn').forEach(btn => btn.addEventListener('click', async () => {
    await deleteWithUndo(`/api/messages/${btn.dataset.msgId}`, 'Message deleted', renderBoardFamilyTab, '#mb-post-btn');
  }));
  document.querySelectorAll('.mb-pin-btn').forEach(btn => btn.addEventListener('click', async () => {
    const card = document.querySelector(`[data-msg-id="${btn.dataset.msgId}"]`);
    const isPinned = card && card.dataset.pinned === '1';
    await apiFetch(`/api/messages/${btn.dataset.msgId}`, { method: 'PUT', body: JSON.stringify({ pinned: isPinned ? 0 : 1 }) });
    renderBoardFamilyTab();
  }));
}

// ── Family Hub · Meals sub-tab ───────────────────────────────────────────────
// A 14-day plan. Which slots (breakfast / lunch / dinner) the household plans
// is settings.mealplan_slots — toggled at the top of this tab. Tap a slot on a
// day to plan/edit/clear it. Same /api/meals endpoints the wall widget uses.
const MP_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MP_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MP_SLOTS = ['breakfast', 'lunch', 'dinner'];
const MP_SLOT_NAME = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
function mpIso(offset) {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function mpParseSlots(raw) {
  const list = String(raw || 'dinner').split(',').map(s => s.trim().toLowerCase()).filter(s => MP_SLOTS.includes(s));
  return MP_SLOTS.filter(s => list.includes(s)).length ? MP_SLOTS.filter(s => list.includes(s)) : ['dinner'];
}
let _mpEdit = null; // { date, slot } of the open inline editor, or null
async function renderMealsFamilyTab() {
  const content = familyBody();
  const from = mpIso(0), to = mpIso(13);
  let rows = [], settings = {}, recipes = [];
  try { [rows, settings, recipes] = await Promise.all([apiFetch(`/api/meals?from=${from}&to=${to}`), apiFetch('/api/settings'), apiFetch('/api/recipes').catch(() => [])]); } catch {}
  if (!Array.isArray(recipes)) recipes = [];
  const activeSlots = mpParseSlots(settings && settings.mealplan_slots);
  const byKey = {};
  (Array.isArray(rows) ? rows : []).forEach(m => { byKey[m.date + '|' + (m.slot || 'dinner')] = m; });

  const slotToggles = MP_SLOTS.map(s =>
    `<button type="button" class="mp-slot-toggle ${activeSlots.includes(s) ? 'on' : ''}" data-slot="${s}"
      style="border:1px solid var(--border);border-radius:999px;padding:5px 12px;font-size:12.5px;cursor:pointer;background:${activeSlots.includes(s) ? 'var(--accent)' : 'transparent'};color:${activeSlots.includes(s) ? '#fff' : 'var(--text)'}">${MP_SLOT_NAME[s]}</button>`
  ).join('');

  const dayCards = [];
  for (let i = 0; i < 14; i++) {
    const date = mpIso(i);
    const [y, mo, d] = date.split('-').map(Number);
    const dow = new Date(y, mo - 1, d).getDay();
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${MP_DOW[dow]} ${MP_MON[mo - 1]} ${d}`;
    const slotRows = activeSlots.map(slot => {
      const m = byKey[date + '|' + slot];
      if (_mpEdit && _mpEdit.date === date && _mpEdit.slot === slot) {
        return `
          <div class="mp-editrow" data-mp-date="${date}" data-mp-slot="${slot}" style="padding:8px 0 4px">
            <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px">${activeSlots.length > 1 ? MP_SLOT_NAME[slot] + ' · ' : ''}${label}</div>
            <input class="form-input mp-f-title" maxlength="80" placeholder="Tacos, leftovers, Grandma's…" value="${escapeHtml(m ? m.title : '')}">
            ${recipes.length ? `<select class="form-input mp-f-recipe" style="margin-top:8px"><option value="">No recipe</option>${recipes.map(r => `<option value="${r.id}" data-title="${escapeHtml(r.title)}" ${m && m.recipe_id === r.id ? 'selected' : ''}>${escapeHtml(r.title)}</option>`).join('')}</select>` : ''}
            <textarea class="form-input mp-f-notes" rows="2" maxlength="300" placeholder="Notes (optional)" style="margin-top:8px;resize:none">${escapeHtml(m ? m.notes : '')}</textarea>
            <div style="display:flex;gap:8px;margin-top:8px">
              <button type="button" class="mp-f-save" style="flex:1;background:var(--accent);border:none;border-radius:10px;padding:9px;color:#fff;font-weight:700;cursor:pointer">Save</button>
              <button type="button" class="mp-f-clear ghost small">Clear</button>
              <button type="button" class="mp-f-cancel ghost small">Cancel</button>
            </div>
          </div>`;
      }
      return `
        <div class="mp-slot-row" data-mp-date="${date}" data-mp-slot="${slot}" style="display:flex;align-items:center;gap:10px;padding:7px 0;cursor:pointer">
          ${activeSlots.length > 1 ? `<span style="font-size:11px;font-weight:700;color:var(--muted);min-width:64px">${MP_SLOT_NAME[slot]}</span>` : ''}
          <span style="flex:1;font-size:14px;${m ? 'color:var(--text)' : 'color:var(--muted);opacity:0.7'}">${m ? escapeHtml(m.title) : '+ Add'}</span>
          ${m && m.recipe_id && m.recipe_title ? `<button type="button" class="mp-open-recipe ghost small" data-recipe="${m.recipe_id}" title="Open the recipe">${phqIco('pan')}</button><button type="button" class="mp-cook ghost small" data-recipe="${m.recipe_id}" data-title="${escapeHtml(m.recipe_title)}">Cook</button>` : ''}
        </div>`;
    }).join('');
    dayCards.push(`
      <div class="settings-card" style="padding:10px 14px${i === 0 ? ';border-left:3px solid var(--accent)' : ''}">
        <div style="font-size:12.5px;font-weight:${i === 0 ? '700' : '600'};color:${i === 0 ? 'var(--accent)' : 'var(--muted)'};margin-bottom:2px">${label}</div>
        ${slotRows}
      </div>`);
  }

  content.innerHTML = `
    <div style="padding:4px 0 14px">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <span style="font-size:12px;color:var(--muted)">Plan</span>
        ${slotToggles}
        <div class="spacer" style="flex:1"></div>
        <button type="button" id="mp-copy-week" class="ghost small">${phqIco('copy')} Copy last week</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">${dayCards.join('')}</div>
      <p style="font-size:11px;color:var(--muted);margin-top:14px">Also shows as a Meal Plan widget on the wall display. Tap a meal to plan it.</p>
    </div>
  `;
  wireMealsFamilyTab(activeSlots);
}
function wireMealsFamilyTab(activeSlots) {
  document.querySelectorAll('.mp-slot-toggle').forEach(btn => btn.addEventListener('click', async () => {
    const s = btn.dataset.slot;
    let next = activeSlots.includes(s) ? activeSlots.filter(x => x !== s) : [...activeSlots, s];
    next = MP_SLOTS.filter(x => next.includes(x));
    if (!next.length) { showToast('Keep at least one meal'); return; }
    try { await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ mealplan_slots: next.join(',') }) }); } catch {}
    _mpEdit = null;
    renderMealsFamilyTab();
  }));
  document.querySelectorAll('.mp-slot-row').forEach(row => row.addEventListener('click', () => {
    _mpEdit = { date: row.dataset.mpDate, slot: row.dataset.mpSlot };
    renderMealsFamilyTab();
  }));
  // a planned meal that is a recipe: open it (in the Recipes tab), or cook it on a screen
  document.querySelectorAll('.mp-open-recipe').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    try { localStorage.setItem('rcp_view_v1', JSON.stringify({ id: Number(b.dataset.recipe), servings: 0, at: Date.now() })); } catch {}
    if (typeof renderFamilySubtab === 'function') renderFamilySubtab('recipes');
  }));
  document.querySelectorAll('.mp-cook').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); mpCook(Number(b.dataset.recipe)); }));
  const openRow = _mpEdit ? document.querySelector(`.mp-editrow[data-mp-date="${_mpEdit.date}"][data-mp-slot="${_mpEdit.slot}"]`) : null;
  if (openRow) {
    const titleEl = openRow.querySelector('.mp-f-title');
    if (titleEl) setTimeout(() => titleEl.focus(), 30);
    const recipeSel = openRow.querySelector('.mp-f-recipe');
    if (recipeSel) recipeSel.addEventListener('change', () => {          // choosing a recipe names the meal after it when no name has been typed
      const titleInput = openRow.querySelector('.mp-f-title'), opt = recipeSel.selectedOptions[0];
      if (opt && opt.dataset.title && !titleInput.value.trim()) titleInput.value = opt.dataset.title;
    });
    const submit = async (title) => {
      const notes = openRow.querySelector('.mp-f-notes').value || '';
      const body = { title, notes };
      if (recipeSel) body.recipe_id = recipeSel.value ? Number(recipeSel.value) : null;
      try {
        const r = await apiFetch(`/api/meals/${_mpEdit.date}/${_mpEdit.slot}`, { method: 'PUT', body: JSON.stringify(body) });
        if (r && r.error) { showToast('❌ ' + r.error); return; }
        _mpEdit = null;
        renderMealsFamilyTab();
      } catch { showToast('❌ Could not save — try again'); }
    };
    openRow.querySelector('.mp-f-save').addEventListener('click', () => {
      const t = (openRow.querySelector('.mp-f-title').value || '').trim();
      if (!t) { showToast('Enter a meal, or tap Clear'); return; }
      submit(t);
    });
    openRow.querySelector('.mp-f-clear').addEventListener('click', () => submit(''));
    openRow.querySelector('.mp-f-cancel').addEventListener('click', () => { _mpEdit = null; renderMealsFamilyTab(); });
  }
  const copyBtn = $('mp-copy-week');
  if (copyBtn) copyBtn.addEventListener('click', async () => {
    copyBtn.disabled = true;
    try {
      const prev = await apiFetch(`/api/meals?from=${mpIso(-7)}&to=${mpIso(-1)}`);
      const cur = await apiFetch(`/api/meals?from=${mpIso(0)}&to=${mpIso(6)}`);
      const prevByKey = {};
      (Array.isArray(prev) ? prev : []).forEach(m => {
        const off = Math.round((new Date(m.date + 'T00:00:00') - new Date(mpIso(-7) + 'T00:00:00')) / 86400000);
        prevByKey[off + '|' + (m.slot || 'dinner')] = m; // off 0..6
      });
      const curKeys = new Set((Array.isArray(cur) ? cur : []).map(m => (m.date) + '|' + (m.slot || 'dinner')));
      let copied = 0;
      for (let i = 0; i < 7; i++) {
        for (const slot of activeSlots) {
          const src = prevByKey[i + '|' + slot];
          const dstKey = mpIso(i) + '|' + slot;
          if (src && src.title && !curKeys.has(dstKey)) {
            await apiFetch(`/api/meals/${mpIso(i)}/${slot}`, { method: 'PUT', body: JSON.stringify({ title: src.title, notes: src.notes || '', recipe_id: src.recipe_id || null }) });
            copied++;
          }
        }
      }
      showToast(copied ? `Copied ${copied} meal${copied === 1 ? '' : 's'}` : 'Nothing to copy (last week empty, or this week already planned)');
      renderMealsFamilyTab();
    } catch { showToast('❌ Could not copy'); }
    finally { copyBtn.disabled = false; }
  });
}

async function saveReminderFromModal() {
  const name = $('mr-f-name').value.trim();
  const activeTypeBtn = document.querySelector('.mr-icontype-btn.active');
  const iconType = activeTypeBtn ? activeTypeBtn.dataset.icontype : 'emoji';
  let icon;
  if (iconType === 'text') {
    icon = $('mr-f-icon-text').value.trim();
    if (!icon) { showToast('Enter a short text label, or switch to Emoji/Image'); return; }
  } else if (iconType === 'image') {
    if (!_mrPendingIconImage) { showToast('Choose an image first, or switch to Emoji/Text'); return; }
    icon = null;
  } else {
    icon = $('mr-f-icon').value.trim() || '📌';
  }
  const scheduleType = $('mr-f-type').value;
  if (!name) { showToast('Give this reminder a name first'); return; }
  const startDate = $('mr-f-start-date').value;
  let scheduleConfig;
  if (scheduleType === 'once') {
    if (!startDate) { showToast('Pick a date'); return; }
    scheduleConfig = { startDate };
  } else if (scheduleType === 'weekly') {
    const days = [...document.querySelectorAll('.mr-dow-btn.active')].map(b => parseInt(b.dataset.dow, 10));
    if (!days.length) { showToast('Pick at least one day of the week'); return; }
    const weekInterval = parseInt($('mr-f-week-interval').value, 10) || 1;
    scheduleConfig = { daysOfWeek: days, weekInterval, startDate };
  } else if (scheduleType === 'interval') {
    const intervalDays = parseInt($('mr-f-interval-days').value, 10);
    if (!intervalDays || intervalDays < 1 || !startDate) { showToast('Fill in both the interval and start date'); return; }
    scheduleConfig = { intervalDays, startDate };
  } else if (scheduleType === 'monthly') {
    const monthInterval = parseInt($('mr-f-month-interval').value, 10) || 1;
    const monthlyMode = $('mr-f-monthly-mode').value;
    if (!startDate) { showToast('Pick a start date'); return; }
    scheduleConfig = { monthlyMode, monthInterval, startDate };
    if (monthlyMode === 'dayOfMonth') {
      const dayOfMonth = parseInt($('mr-f-day-of-month').value, 10);
      if (!dayOfMonth || dayOfMonth < 1 || dayOfMonth > 31) { showToast('Pick a valid day of the month'); return; }
      scheduleConfig.dayOfMonth = dayOfMonth;
    } else {
      scheduleConfig.nthWeek = parseInt($('mr-f-nth-week').value, 10);
      scheduleConfig.nthWeekday = parseInt($('mr-f-nth-weekday').value, 10);
    }
  } else { // yearly
    const yearInterval = parseInt($('mr-f-year-interval').value, 10) || 1;
    const yearlyMonth = parseInt($('mr-f-yearly-month').value, 10);
    const yearlyMode = $('mr-f-yearly-mode').value;
    if (!startDate) { showToast('Pick a start date'); return; }
    scheduleConfig = { yearlyMode, yearlyMonth, yearInterval, startDate };
    if (yearlyMode === 'date') {
      const yearlyDay = parseInt($('mr-f-yearly-day').value, 10);
      if (!yearlyDay || yearlyDay < 1 || yearlyDay > 31) { showToast('Pick a valid day'); return; }
      scheduleConfig.yearlyDay = yearlyDay;
    } else {
      scheduleConfig.yearlyNthWeek = parseInt($('mr-f-yearly-nth-week').value, 10);
      scheduleConfig.yearlyNthWeekday = parseInt($('mr-f-yearly-nth-weekday').value, 10);
    }
  }
  // Universal end condition, layered onto whichever pattern was built above.
  const endType = scheduleType === 'once' ? 'never' : $('mr-f-end-type').value;
  if (scheduleType !== 'once') scheduleConfig.endType = endType;
  if (endType === 'onDate') {
    const endDate = $('mr-f-end-date').value;
    if (!endDate) { showToast('Pick an end date'); return; }
    scheduleConfig.endDate = endDate;
  } else if (endType === 'afterCount') {
    const endCount = parseInt($('mr-f-end-count').value, 10);
    if (!endCount || endCount < 1) { showToast('Enter how many times it should repeat'); return; }
    scheduleConfig.endCount = endCount;
  }
  const payload = {
    name, icon, icon_type: iconType,
    icon_image: iconType === 'image' ? _mrPendingIconImage : undefined,
    schedule_type: scheduleType, schedule_config: scheduleConfig,
  };
  const saveBtn = $('mr-f-save');
  saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
  try {
    if (_manageRemindersEditingId) {
      await apiFetch(`/api/reminders/${_manageRemindersEditingId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/api/reminders', { method: 'POST', body: JSON.stringify(payload) });
    }
    showToast('Reminder saved ✓');
    renderManageRemindersListView();
  } catch {
    showToast('❌ Could not save — try again');
    saveBtn.disabled = false; saveBtn.textContent = 'Save';
  }
}
(function wireManageRemindersModal() {
  $('mr-close-btn').addEventListener('click', () => $('manage-reminders-overlay').classList.remove('open'));
  $('manage-reminders-overlay').addEventListener('click', (e) => { if (e.target.id === 'manage-reminders-overlay') $('manage-reminders-overlay').classList.remove('open'); });
})();

// ── Undo history for the layout editor ────────────────────────────────────────
// We snapshot the widget array BEFORE each change (move, resize, add, delete) so a
// single Undo restores the previous arrangement — handy when a widget gets nudged
// by accident. History is per editing session (cleared when the layout reloads).
let layoutHistory = [];
const MAX_HISTORY = 30;
function snapshotLayout() {
  try {
    layoutHistory.push(JSON.stringify(layoutWidgets));
    if (layoutHistory.length > MAX_HISTORY) layoutHistory.shift();
    updateUndoButton();
  } catch {}
}
function undoLayout() {
  if (!layoutHistory.length) return;
  const prev = layoutHistory.pop();
  try {
    layoutWidgets = JSON.parse(prev);
    // Keep selection valid.
    if (selectedId && !layoutWidgets.find(w => w.id === selectedId)) selectedId = null;
    rebuildCanvas();
    renderLayerList();
    drawWidgetSettingsPanel();
    updateUndoButton();
  } catch {}
}
function updateUndoButton() {
  const btn = $('layout-undo-btn');
  if (btn) {
    const has = layoutHistory.length > 0;
    btn.disabled = !has;
    btn.classList.toggle('undo-ready', has);
  }
}

// ── Layer list — tap a widget by name to select it ────────────────────────────
// Makes it easy to grab a widget that's hard to tap on the canvas (e.g. one behind
// a full-screen photo). Mirrors canvas selection both ways.
function renderLayerList() {
  const box = $('widget-layer-list');
  if (!box) return;
  if (!layoutWidgets.length) {
    box.innerHTML = '<div class="layer-empty">No widgets yet — add one below.</div>';
    return;
  }
  box.innerHTML = layoutWidgets.map(w => {
    const def = WIDGET_DEFS.find(d => d.type === w.type) || { icon:'?', label:w.type };
    const isSelected = w.id === selectedId;
    return `<div class="swipe-wrap" data-layer-wrap="${w.id}"><div class="swipe-bg swipe-bg-delonly" aria-hidden="true"><span class="swipe-bg-del">Remove</span></div><button class="layer-row swipe-card${isSelected ? ' active' : ''}" data-layer="${w.id}">
      <span class="layer-ic">${def.icon}</span>
      <span class="layer-name">${def.label}</span>
      <span class="layer-expand" data-layer-expand="${w.id}" title="Make 10% bigger">⤢</span>
      <span class="layer-del" data-layer-del="${w.id}" title="Remove">✕</span>
    </button></div>`;
  }).join('');
  box.querySelectorAll('.layer-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.dataset.layerDel !== undefined || e.target.dataset.layerExpand !== undefined) return;
      selectWidget(row.dataset.layer);
    });
  });
  const remove = (id) => {
    snapshotLayout();                                             // Undo in the bar above brings it back
    removeLayoutWidget(id);
    if (selectedId === id) { selectedId = null; drawWidgetSettingsPanel(); }
    rebuildCanvas(); renderLayerList();
  };
  box.querySelectorAll('[data-layer-wrap]').forEach((wrap) => wireRowSwipe(wrap, { left: () => remove(wrap.dataset.layerWrap) }));   // a finger swipes left; a mouse has the x
  box.querySelectorAll('[data-layer-del]').forEach(x => x.addEventListener('click', (e) => { e.stopPropagation(); remove(x.dataset.layerDel); }));
  // Always present in the DOM for every row (shown/hidden via CSS keyed off
  // the row's .active class, see .layer-row .layer-expand below) rather than
  // conditionally rendered here based on selection — selectWidget() below
  // does a lightweight direct class-toggle on the existing row rather than a
  // full re-render (for responsiveness when just clicking between widgets),
  // so conditionally including this button in the template would only ever
  // update on a FULL layer-list rebuild (add/delete), not on a normal
  // selection click — confirmed this the hard way via a live test that
  // selected a widget and found the button never actually appeared. Exists
  // specifically for widgets that have gotten too small to grab a resize
  // handle on, or to find enough margin around to click a delete button on
  // the canvas itself. Grows 10% per click, anchored on the widget's current
  // CENTER (not its top-left corner) so it visibly grows in place rather
  // than shifting position as it expands — same snap()/clamp() helpers the
  // canvas drag-resize logic already uses, so the result always lands
  // on-grid and never pushes the widget off the canvas edge.
  box.querySelectorAll('[data-layer-expand]').forEach(x => {
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = x.dataset.layerExpand;
      const w = layoutWidgets.find(x => x.id === id);
      if (!w) return;
      if (layoutIsCards() && w.card && cardEligible(w)) { cardResizeBy(w, 1, 1); return; }      // a card grows by a whole column and row, never over another card
      snapshotLayout();
      const minSize = GRID * 2;
      const newW = clamp(snap(w.w * 1.1), minSize, 100);
      const newH = clamp(snap(w.h * 1.1), minSize, 100);
      const dw = newW - w.w, dh = newH - w.h;
      w.x = clamp(snap(w.x - dw / 2), 0, 100 - newW);
      w.y = clamp(snap(w.y - dh / 2), 0, 100 - newH);
      w.w = newW; w.h = newH;
      rebuildCanvas(); renderLayerList();
    });
  });
}

// Persist the current layout to the server immediately (used by manual save and the
// debounced auto-save). Pushes to the display in real time via the normal layout API.
async function persistLayoutNow() {
  if (typeof appRotNormalize === 'function') appRotNormalize();
  const displayParam = currentDisplaySlug ? '?display=' + encodeURIComponent(currentDisplaySlug) : '';
  const attemptedWidgets = layoutWidgets;
  saveState('saving');
  const r = await apiFetch(`/api/layouts/${layoutOrientation}${displayParam}`, {
    method: 'PUT', body: JSON.stringify({ widgets: attemptedWidgets })
  });
  if (r && !r.error) saveState(saveFailed(r) ? 'failed' : 'saved', () => persistLayoutNow());
  if (r && r.error) {
    $('save-pill').classList.remove('show');
    // Rejected (e.g. the widget limit) — revert to what the server actually has
    // rather than leaving the UI showing a widget that didn't really save, which
    // would otherwise just silently vanish next reload with no explanation.
    showToast('❌ ' + r.error);
    try {
      const fresh = await apiFetch(`/api/layouts/${layoutOrientation}${displayParam}`);
      if (fresh && Array.isArray(fresh.widgets)) { layoutWidgets = fresh.widgets; rebuildCanvas(); renderLayerList(); }
    } catch {}
  }
}

// Debounced auto-save: edits push to the display shortly after you stop moving things,
// so the wall updates in near-real-time without tapping Save. A short delay coalesces
// rapid drags/resizes into a single write.
let _autoSaveTimer = null;
// Camera widget settings-panel state (app-side mirror of display.html's own).
let _appCamForm = { open: false, editId: null, source: 'url' };
let _appCamPanelWidgetId = null;
let _appCamList = [];
let _autoSaveEnabled = false; // turned on once the Layout tab is fully loaded
function autoSaveLayout() {
  if (!_autoSaveEnabled) return;
  clearTimeout(_autoSaveTimer);
  _autoSaveTimer = setTimeout(() => { persistLayoutNow().catch(()=>{}); }, 500);
}

function rebuildCanvas() {
  const canvas = $('editor-canvas');
  if (!canvas) return;
  canvas.innerHTML = '';
  if (typeof cardsDecorateCanvas === 'function') cardsDecorateCanvas(canvas);      // a Cards layout is a board of tile slots
  // A rotation shows as one box (the member being edited); the others wait behind it. See 11-widget-rotation.js.
  if (typeof appRotNormalize === 'function') appRotNormalize();
  layoutWidgets.forEach(w => { if (typeof appRotIsFront !== 'function' || appRotIsFront(w)) canvas.appendChild(makeEditorWidget(w)); });
  autoSaveLayout(); // any change that rebuilds the canvas also pushes to the display
}

function makeEditorWidget(w) {
  const def = WIDGET_DEFS.find(d => d.type === w.type) || { icon:'?', label: w.type };
  const el = document.createElement('div');
  // Full-screen background: a rendering-time-only override, deliberately never
  // touching the widget's own stored x/y/w/h — unchecking it later restores
  // exactly where it was with no restore logic needed. Behaves like a locked
  // widget for drag/resize purposes (moving/resizing would have no visible
  // effect while the override is active, which would just be confusing) but
  // isn't the SAME as being locked — gets its own badge/tooltip so it's clear
  // why, not mistaken for the person having locked it themselves.
  const fsBg = !!w.photoFullscreenBg;
  const noDragResize = w.locked || fsBg;
  el.className = 'editor-widget' + (w.id === selectedId ? ' selected' : '') + (w.locked ? ' locked' : '') + (fsBg ? ' fullscreen-bg' : '') + (w.card ? ' is-card' : '');
  el.dataset.id = w.id;
  if (fsBg) {
    el.style.left = '0%';
    el.style.top = '0%';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.zIndex = (w.id === selectedId) ? 999 : -1;
  } else {
    el.style.left   = w.x + '%';
    el.style.top    = w.y + '%';
    el.style.width  = w.w + '%';
    el.style.height = w.h + '%';
    if (w.id === selectedId) el.style.zIndex = 999;
  }
  const labelText = (w.type === 'text' && (w.textContent || '').trim())
    ? `${(w.textContent).trim().slice(0, 24)}${w.textContent.trim().length > 24 ? '…' : ''}`
    : def.label;
  el.innerHTML = `
    <div class="w-label">${def.icon} ${labelText.replace(/</g,'&lt;')}</div>
    ${w.locked ? `<div class="w-lock-badge" title="Position locked — unlock in settings to move or resize">${phqIco('lock')}</div>` : ''}
    ${fsBg ? `<div class="w-lock-badge" title="Full-screen background — turn off in settings to move or resize">${phqIco('photo')}</div>` : ''}
    <button class="w-del" data-id="${w.id}">✕</button>
    ${noDragResize ? '' : (w.card && cardEligible(w) ? `<div class="resize-handle rh-se" data-id="${w.id}" data-corner="se" title="Drag to make it bigger or smaller"></div>` : `
    <div class="resize-handle rh-nw" data-id="${w.id}" data-corner="nw"></div>
    <div class="resize-handle rh-ne" data-id="${w.id}" data-corner="ne"></div>
    <div class="resize-handle rh-sw" data-id="${w.id}" data-corner="sw"></div>
    <div class="resize-handle rh-se" data-id="${w.id}" data-corner="se"></div>
    <div class="resize-handle rh-n" data-id="${w.id}" data-corner="n"></div>
    <div class="resize-handle rh-s" data-id="${w.id}" data-corner="s"></div>
    <div class="resize-handle rh-e" data-id="${w.id}" data-corner="e"></div>
    <div class="resize-handle rh-w" data-id="${w.id}" data-corner="w"></div>
    `)}
  `;

  // Select on tap — with cycle-through for overlapping widgets. If several widgets
  // sit under the tap point, the first tap grabs the topmost; tapping the same spot
  // again steps to the next one underneath (and wraps around). This is how you reach
  // a widget hidden behind a full-screen photo without fighting the z-order.
  el.addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('w-del') || e.target.classList.contains('resize-handle') || e.target.closest('.w-rot-badge')) return;
    e.preventDefault();

    // Which widgets sit under this point, topmost last.
    const stack = widgetsAtPoint(e.clientX, e.clientY);
    let target;
    if (selectedId && stack.some(s => s.id === selectedId)) {
      // The already-selected widget is under the cursor → DRAG IT. Don't cycle to
      // the one behind; cycling only happens on a tap that doesn't turn into a drag
      // (handled on pointerup below). This is what lets you grab-and-move a selected
      // widget without it jumping to the layer beneath.
      target = selectedId;
    } else {
      // Nothing selected here yet → grab the topmost widget under the point.
      target = stack.length ? stack[stack.length - 1].id : w.id;
    }
    const tw = layoutWidgets.find(x => x.id === target) || w;
    selectWidget(tw.id);
    const targetEl = document.querySelector(`.editor-widget[data-id="${tw.id}"]`) || el;
    if (!tw.locked && !tw.photoFullscreenBg) startDrag(e, tw, targetEl, 'move');

    // If this press ends WITHOUT a drag (a tap), and there are overlapping widgets,
    // cycle to the next one down so taps still let you reach covered widgets.
    const downX = e.clientX, downY = e.clientY;
    const onUp = (ev) => {
      window.removeEventListener('pointerup', onUp);
      const moved = Math.abs(ev.clientX - downX) > 4 || Math.abs(ev.clientY - downY) > 4;
      if (!moved && stack.length > 1) {
        const idx = stack.findIndex(s => s.id === selectedId);
        const next = idx === -1 ? stack[stack.length - 1].id
                                : stack[(idx - 1 + stack.length) % stack.length].id;
        if (next !== selectedId) selectWidget(next);
      }
    };
    window.addEventListener('pointerup', onUp);
  });

  if (typeof appRotBadge === 'function') appRotBadge(el, w);

  // Delete
  el.querySelector('.w-del').addEventListener('click', (e) => {
    e.stopPropagation();
    snapshotLayout();
    removeLayoutWidget(w.id);
    if (selectedId === w.id) { selectedId = null; drawWidgetSettingsPanel(); }
    rebuildCanvas(); renderLayerList();
  });

  // Resize — one handle per corner, each anchoring the opposite corner in place
  el.querySelectorAll('.resize-handle').forEach(handle => {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      startDrag(e, w, el, 'resize', handle.dataset.corner);
    });
  });

  return el;
}

function selectWidget(id) {
  selectedId = id;
  // Picking a member of a rotation brings it to the front of its box.
  if (layoutWidgets.some(w => w.id === id) && !document.querySelector('.editor-widget[data-id="' + id + '"]')) rebuildCanvas();
  document.querySelectorAll('.editor-widget').forEach(el => {
    el.classList.toggle('selected', el.dataset.id === id);
  });
  document.querySelectorAll('.layer-row').forEach(row => {
    row.classList.toggle('active', row.dataset.layer === id);
  });
  drawWidgetSettingsPanel();
}

// Given a tap point (client coords) and the widget that physically received the
// event, return which widget id should be selected. When multiple widgets overlap
// the point, repeated taps cycle downward through the stack so you can reach a
// covered widget. The DOM order of .editor-widget reflects array order; later =
// visually on top (plus the selected one is bumped via z-index), so we cycle in a
// stable, predictable order.
// All widgets covering a client point, in array order (topmost last). Shared by the
// press-to-drag / tap-to-cycle logic.
function widgetsAtPoint(clientX, clientY) {
  const canvas = $('editor-canvas');
  if (!canvas) return [];
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) / rect.width) * 100;
  const py = ((clientY - rect.top) / rect.height) * 100;
  return layoutWidgets.filter(w =>
    (typeof appRotIsFront !== 'function' || appRotIsFront(w)) && px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h
  );
}

function pickWidgetAt(clientX, clientY, fallbackId) {
  const canvas = $('editor-canvas');
  if (!canvas) return fallbackId;
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) / rect.width) * 100;
  const py = ((clientY - rect.top) / rect.height) * 100;
  // All widgets covering the point, in array order.
  const hits = layoutWidgets.filter(w =>
    px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h
  );
  if (hits.length <= 1) return hits.length ? hits[0].id : fallbackId;
  // Cycle: if the currently selected widget is in the stack, pick the next one
  // (wrapping); otherwise start from the topmost (last in array order).
  const idx = hits.findIndex(w => w.id === selectedId);
  if (idx === -1) return hits[hits.length - 1].id;
  return hits[(idx - 1 + hits.length) % hits.length].id; // step downward through the stack
}

let cachedTodoistProjects = null; // cache so we don't refetch every time the panel redraws

let _wsDraw = 0;
async function drawWidgetSettingsPanel() {
  const _st = {}, mine = ++_wsDraw;
  const panel = $('widget-settings-panel');
  if (!panel) return;
  // Any control change inside the settings panel triggers a debounced auto-save, so
  // property edits (font, color, which kids show, etc.) push to the display in real
  // time too. Attached once; survives panel re-renders since it's on the container.
  if (!panel._autoSaveBound) {
    panel.addEventListener('input', () => autoSaveLayout());
    panel.addEventListener('change', () => autoSaveLayout());
    panel._autoSaveBound = true;
  }
  const w = layoutWidgets.find(x => x.id === selectedId);

  if (!w) { panel.innerHTML = ''; livePinUpdate(); return; }

  const def = WIDGET_DEFS.find(d => d.type === w.type) || { icon:'?', label: w.type };
  const isCalendarWidget = w.type === 'minical' || w.type === 'upcoming' || w.type === 'today' || w.type === 'agenda' || w.type === 'daycard';

  _st.typeSpecificHtml = '';
  if (WS_SMALL[w.type]) {
    _st.typeSpecificHtml = await WS_SMALL[w.type][0](w);
  } else if (w.type === 'clock') {
    drawWidgetSettingsPanel_Build_clock({ w, _st });
  } else if (w.type === 'date') {
    _st.typeSpecificHtml = wsGroup('', wsSlider('date-font-range', 'Text Size', w.dateFontPx || 24, { min: 10, max: 200 })
      + dateFormatOverrideRowHtml('date-format-select', w.dateFormat)
      + wsNote('Only for this widget. For every date on the screen: Settings, Display, Date Format.'));
  } else if (w.type === 'datetime') {
    drawWidgetSettingsPanel_Build_datetime({ w, _st });
  } else if (w.type === 'flightmap') {
    await drawWidgetSettingsPanel_Build_flightmap({ w, _st });
  } else if (w.type === 'camera') {
    await drawWidgetSettingsPanel_Build_camera({ w, _st });
  } else if (w.type === 'weather' || w.type === 'weatherCurrent' || w.type === 'weatherForecast' || w.type === 'weatherHourly' || w.type === 'weatherComboForecast') {
    drawWidgetSettingsPanel_Build_weather({ w, _st });
  } else if (w.type === 'minical') {
    drawWidgetSettingsPanel_Build_minical({ w, _st });
  } else if (w.type === 'upcoming') {
    drawWidgetSettingsPanel_Build_upcoming({ w, _st });
  } else if (w.type === 'today') {
    drawWidgetSettingsPanel_Build_today({ w, _st });
  } else if (w.type === 'agenda') {
    drawWidgetSettingsPanel_Build_agenda({ w, _st });
  } else if (w.type === 'countdown') {
    drawWidgetSettingsPanel_Build_countdown({ w, _st });
  } else if (w.type === 'radar') {
    drawWidgetSettingsPanel_Build_radar({ w, _st });
  } else if (w.type === 'timer') {
    drawWidgetSettingsPanel_Build_timer({ w, _st });
  } else if (w.type === 'layoutswitcher') {
    drawWidgetSettingsPanel_Build_layoutswitcher({ w, _st });
  } else if (w.type === 'sports') {
    _st.typeSpecificHtml = '<p style="font-size:13px;color:var(--muted);margin:0">This widget was replaced by Game Hub. Delete it, then add a Game Hub widget from the list.</p>';
  } else if (w.type === 'gamehub') {
    drawWidgetSettingsPanel_Build_gamehub({ w, _st });
  } else if (w.type === 'entitystatus') {
    drawWidgetSettingsPanel_Build_entitystatus({ w, _st });
  } else if (w.type === 'smarthomeDashboard') {
    drawWidgetSettingsPanel_Build_smarthomeDashboard({ w, _st });
  } else if (w.type === 'groupcontrol') {
    drawWidgetSettingsPanel_Build_groupcontrol({ w, _st });
  } else if (w.type === 'daycard') {
    drawWidgetSettingsPanel_Build_daycard({ w, _st });
  }

  // Shared "Content" filters for the three calendar-data widgets: which calendars
  // to pull from, and whether to include ongoing multi-day events.
  _st.contentHtml = '';
  if (isCalendarWidget) {
    drawWidgetSettingsPanel_Build_isCalendarWidget({ w, _st });
  }

  // Text color override — available on every widget type, since washed-out text
  // over a photo background can affect any of them, not just the calendar widgets.
  const hasOverride = !!w.textColor;
  const hasOverride2 = !!w.textColor2;
  const tileOpacityVal = (w.tileOpacity !== undefined ? w.tileOpacity : 0);
  const textOpacityVal = (w.textOpacity !== undefined ? w.textOpacity : 100);
  const colorHtml = `
    <div class="settings-row">
      <label style="display:flex;justify-content:space-between;align-items:center">
        Text Color
        ${hasOverride ? `<button id="text-color-reset-btn" style="background:none;border:none;color:var(--accent);font-size:12px;font-weight:600;cursor:pointer;padding:6px 4px">Use Default</button>` : ''}
      </label>
      <div id="widget-text-color-swatches" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px"></div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:10px">
        <input type="color" id="widget-text-color-custom" value="${w.textColor || '#e8edf5'}"
          style="width:36px;height:36px;border-radius:8px;border:1px solid var(--border);background:none;cursor:pointer;padding:0">
        <span style="font-size:12px;color:var(--muted)">${hasOverride ? 'Custom color' : 'Currently using the global default'}</span>
      </div>
      <label class="toggle-row" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
        <span>Use a different color for secondary text ${infoBtn("For widgets with more than one kind of text — like a clock's AM/PM, or a date's day-of-week vs. full date — this lets those secondary parts have their own color instead of a dimmed version of the main one.")}</span>
        <input type="checkbox" id="widget-text-color2-toggle" ${hasOverride2 ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)">
      </label>
      <div id="widget-text-color2-row" style="display:${hasOverride2 ? 'block' : 'none'};margin-top:10px">
        <div id="widget-text-color2-swatches" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px"></div>
        <div style="display:flex;align-items:center;gap:10px;margin-top:10px">
          <input type="color" id="widget-text-color2-custom" value="${w.textColor2 || '#9aa6c0'}"
            style="width:36px;height:36px;border-radius:8px;border:1px solid var(--border);background:none;cursor:pointer;padding:0">
          <span style="font-size:12px;color:var(--muted)">Secondary text color</span>
        </div>
      </div>
    </div>
    ${cardSettingsHtml(w, 'look')}
    ${layoutIsCards() && cardEligible(w) && w.card ? '' : `<div class="settings-row">
      <label>Tile Background ${infoBtn("Adds a translucent tile behind this widget so text stays readable over busy photos. 0% = no tile (fully see-through).")}</label>
      <div class="range-row">
        <input type="range" id="widget-tile-opacity-range" min="0" max="100" step="5" value="${tileOpacityVal}">
        <span class="range-val" id="widget-tile-opacity-val">${tileOpacityVal === 0 ? 'Off' : tileOpacityVal + '%'}</span>
      </div>
    </div>`}
    <div class="settings-row">
      <label>Text / Color Opacity ${infoBtn("Fades this widget's words and colors so the background shows through. 100% = fully solid.")}</label>
      <div class="range-row">
        <input type="range" id="widget-text-opacity-range" min="1" max="100" step="1" value="${textOpacityVal}">
        <span class="range-val" id="widget-text-opacity-val">${textOpacityVal}%</span>
      </div>
    </div>
  `;

  // Font override — available on every widget type, same "falls back to a
  // display-wide default unless this widget picks its own" pattern as the
  // color override above. The Text widget also has its own, separate font
  // picker in its type-specific settings below — that one still wins if set,
  // since it's applied directly to the text element itself rather than
  // inherited from the wrapper; this one covers every OTHER widget type,
  // which had no way to pick a font at all before now.
  const hasFontOverride = !!w.fontFamily;
  const fontHtml = `
    <div class="settings-row">
      <label style="display:flex;justify-content:space-between;align-items:center">
        Font
        ${hasFontOverride ? `<button id="widget-font-reset-btn" style="background:none;border:none;color:var(--accent);font-size:12px;font-weight:600;cursor:pointer;padding:6px 4px">Use Default</button>` : ''}
      </label>
      <select class="form-input" id="widget-font-select">
        <option value="">${hasFontOverride ? 'Use Default' : 'Using the display default'}</option>
        ${Object.keys(FONT_CHOICES).map(f => `<option value="${f}" ${w.fontFamily === f ? 'selected' : ''}>${f}</option>`).join('')}
      </select>
    </div>
  `;

  if (mine !== _wsDraw) return;                            // another widget was picked while this one's settings were loading
  drawWidgetSettingsPanel_Wire_panelInnerHTML({ panel, w, def, colorHtml, fontHtml, _st });
  if (typeof wireRotationSection === 'function') wireRotationSection(w);
  if (typeof wireConditionSection === 'function') wireConditionSection(w);

  $('widget-lock-toggle').addEventListener('change', (e) => {
    w.locked = e.target.checked;
    rebuildCanvas();
    drawWidgetSettingsPanel();
  });

  // Same expand/delete controls the layer list has, but living right here too
  // — sitting right in front of you next to the widget's own name, instead of
  // needing to scroll down to the layer list to reach them. Particularly for
  // a widget that's gotten too small to grab its own resize handles or
  // delete button directly on the canvas, this is the fastest way back.
  const panelExpandBtn = $('widget-panel-expand-btn');
  if (panelExpandBtn) panelExpandBtn.addEventListener('click', () => {
    snapshotLayout();
    const minSize = GRID * 2;
    const newW = clamp(snap(w.w * 1.1), minSize, 100);
    const newH = clamp(snap(w.h * 1.1), minSize, 100);
    const dw = newW - w.w, dh = newH - w.h;
    w.x = clamp(snap(w.x - dw / 2), 0, 100 - newW);
    w.y = clamp(snap(w.y - dh / 2), 0, 100 - newH);
    w.w = newW; w.h = newH;
    rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel();
    autoSaveLayout(); // a plain button click, not a native change/input event, so it never
                       // reaches the panel's own delegated auto-save listener — same class
                       // of gap as the photo-picker bug, found during that same audit.
  });
  const panelDelBtn = $('widget-panel-del-btn');
  if (panelDelBtn) panelDelBtn.addEventListener('click', () => {
    snapshotLayout();
    removeLayoutWidget(w.id);
    selectedId = null;
    rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel();
    autoSaveLayout(); // same gap as above — without this, a deleted widget could reappear
                       // after a refresh since the deletion itself was never persisted.
  });

  renderFineTune(w);

  // The photo widget's tag dropdown depends on window._photoTags, which is
  // otherwise only populated as a side effect of having visited the Devices tab —
  // if someone opens Layout first, ensure it independently instead of silently
  // only ever offering "All tags".
  if (w.type === 'photo' && window._photoTags === undefined) {
    ensurePhotoTagsLoaded().then(() => { if (selectedId === w.id) drawWidgetSettingsPanel(); });
  }

  renderColorSwatches('widget-text-color-swatches', 'widget-text-color-custom', w.textColor, (val) => {
    w.textColor = val;
    autoSaveLayout(); // swatches are buttons, not native inputs — see the audit note by panelExpandBtn above
    drawWidgetSettingsPanel(); // re-render so "Use Default" appears and label updates
  });
  $('widget-text-color-custom').addEventListener('input', (e) => {
    w.textColor = e.target.value;
  });
  $('widget-text-color-custom').addEventListener('change', () => {
    drawWidgetSettingsPanel(); // commit re-render once the picker closes, avoids redrawing mid-drag
  });
  if ($('text-color-reset-btn')) {
    $('text-color-reset-btn').addEventListener('click', () => {
      delete w.textColor;
      autoSaveLayout();
      drawWidgetSettingsPanel();
    });
  }

  $('widget-font-select').addEventListener('change', (e) => {
    if (e.target.value) { w.fontFamily = e.target.value; } else { delete w.fontFamily; }
    rebuildCanvas();
    drawWidgetSettingsPanel();
  });
  if ($('widget-font-reset-btn')) {
    $('widget-font-reset-btn').addEventListener('click', () => {
      delete w.fontFamily;
      autoSaveLayout();
      rebuildCanvas();
      drawWidgetSettingsPanel();
    });
  }

  $('widget-text-color2-toggle').addEventListener('change', (e) => {
    if (e.target.checked) {
      w.textColor2 = w.textColor2 || '#9aa6c0';
    } else {
      delete w.textColor2;
    }
    drawWidgetSettingsPanel();
  });
  if ($('widget-text-color2-row')) {
    renderColorSwatches('widget-text-color2-swatches', 'widget-text-color2-custom', w.textColor2, (val) => {
      w.textColor2 = val;
      autoSaveLayout();
      drawWidgetSettingsPanel();
    });
    $('widget-text-color2-custom').addEventListener('input', (e) => {
      w.textColor2 = e.target.value;
    });
    $('widget-text-color2-custom').addEventListener('change', () => {
      drawWidgetSettingsPanel();
    });
  }

  wireCardSettings(w);   // 18-cards-layout.js
  if ($('widget-tile-opacity-range')) {
    $('widget-tile-opacity-range').addEventListener('input', (e) => {
      w.tileOpacity = parseInt(e.target.value);
      $('widget-tile-opacity-val').textContent = w.tileOpacity === 0 ? 'Off' : w.tileOpacity + '%';
    });
  }
  if ($('widget-text-opacity-range')) {
    $('widget-text-opacity-range').addEventListener('input', (e) => {
      w.textOpacity = parseInt(e.target.value);
      $('widget-text-opacity-val').textContent = w.textOpacity + '%';
    });
  }

  if (w.type === 'clock') {
    drawWidgetSettingsPanel_Wire_clock({ w });
  } else if (w.type === 'date') {
    $('date-font-range').addEventListener('input', (e) => {
      w.dateFontPx = parseInt(e.target.value);
      $('date-font-val').textContent = w.dateFontPx + 'px';
    });
    if ($('date-format-select')) $('date-format-select').addEventListener('change', (e) => { w.dateFormat = e.target.value; });
  } else if (w.type === 'datetime') {
    drawWidgetSettingsPanel_Wire_datetime({ w });
  } else if (w.type === 'flightmap') {
    drawWidgetSettingsPanel_Wire_flightmap({ w });
  } else if (w.type === 'camera') {
    drawWidgetSettingsPanel_Wire_camera({ w });
  } else if (w.type === 'weather' || w.type === 'weatherCurrent' || w.type === 'weatherForecast' || w.type === 'weatherHourly' || w.type === 'weatherComboForecast') {
    drawWidgetSettingsPanel_Wire_weather({ w });
  }

  if (WS_SMALL[w.type]) WS_SMALL[w.type][1](w);
  if (w.type === 'minical') {
    drawWidgetSettingsPanel_Wire_minical({ w });
  }

  if (w.type === 'upcoming') {
    wsEventListWire({ w }, 'up');
  }

  if (w.type === 'today') {
    wsEventListWire({ w }, 'td');
  }

  if (w.type === 'agenda') {
    wsEventListWire({ w }, 'ag');
  }

  if (w.type === 'countdown') {
    if ($('cd-title')) $('cd-title').addEventListener('input', (e) => { w.cdTitle = e.target.value; });
    if ($('cd-date')) $('cd-date').addEventListener('change', (e) => { w.cdDate = e.target.value; });
    if ($('cd-time')) $('cd-time').addEventListener('change', (e) => { w.cdTime = e.target.value; });
    if ($('cd-repeat')) $('cd-repeat').addEventListener('change', (e) => {
      w.cdRepeatYearly = e.target.checked;
      if ($('cd-hide-past')) $('cd-hide-past').disabled = !!w.cdRepeatYearly;           // a yearly countdown never passes
      if ($('cd-hide-row')) $('cd-hide-row').style.opacity = w.cdRepeatYearly ? '.5' : '';
    });
    if ($('cd-hide-past')) $('cd-hide-past').addEventListener('change', (e) => { w.cdHideWhenPast = e.target.checked; });
    if ($('cd-font-range')) $('cd-font-range').addEventListener('input', (e) => {
      w.cdFontPx = parseInt(e.target.value);
      $('cd-font-val').textContent = w.cdFontPx + 'px';
    });
  }

  if (w.type === 'radar') {
    drawWidgetSettingsPanel_Wire_radar({ w });
  }




  if (w.type === 'timer') {
    drawWidgetSettingsPanel_Wire_timer({ w });
  }

  if (w.type === 'layoutswitcher') {
    drawWidgetSettingsPanel_Wire_layoutswitcher({ w });
  }




  if (w.type === 'gamehub') {
    drawWidgetSettingsPanel_Wire_gamehub({ w });
  }


  if (w.type === 'entitystatus') {
    if ($('ha-entity-picker-btn')) {
      $('ha-entity-picker-btn').addEventListener('click', () => openEntityPicker(w));
    }
    if ($('ha-label-input')) {
      // Typing here directly makes this a genuine custom label — clear the
      // auto-fill tracker so a future entity swap (see openEntityPicker())
      // never silently overwrites what was just typed.
      $('ha-label-input').addEventListener('input', (e) => { w.haLabel = e.target.value; w.haLabelAutoFor = ''; });
    }
    if ($('ha-graph-entity-btn')) $('ha-graph-entity-btn').addEventListener('click', () => openHaEntitySearch({
      current: w.haGraphEntityId,
      onPick: (newId) => { w.haGraphEntityId = newId; autoSaveLayout(); drawWidgetSettingsPanel(); },
    }));
    if ($('ha-graph-entity-clear')) $('ha-graph-entity-clear').addEventListener('click', () => { delete w.haGraphEntityId; autoSaveLayout(); drawWidgetSettingsPanel(); });
    if ($('ha-align-select')) {
      $('ha-align-select').addEventListener('change', (e) => { w.haAlign = e.target.value; });
    }
    if ($('ha-show-unit')) {
      $('ha-show-unit').addEventListener('change', (e) => { w.haShowUnit = e.target.checked; });
    }
    if ($('ha-template-input')) $('ha-template-input').addEventListener('input', (e) => { w.haTemplate = e.target.value; });
    // the helper under the box: insert buttons, recipes, live preview and plain-English errors (public/js/shared/ha-template-builder.js)
    if ($('ha-template-tools') && window.HaTemplateBuilder) HaTemplateBuilder.mount({
      box: $('ha-template-input'), host: $('ha-template-tools'),
      getEntities: () => apiFetch('/api/ha/entities'),
      getAttributes: (id) => apiFetch('/api/ha/entity-details/' + encodeURIComponent(id)),     // the Inspect button (needs the app login, so not offered on the display)
      preview: (template) => apiFetch('/api/ha/template', { method: 'POST', body: JSON.stringify({ template }) }),
    });
    if ($('ha-show-since')) {
      $('ha-show-since').addEventListener('change', (e) => { w.haShowSince = e.target.checked; });
    }
    if ($('ha-show-sparkline')) {
      $('ha-show-sparkline').addEventListener('change', (e) => { w.haShowSparkline = e.target.checked; });
    }
    if ($('ha-font-range')) {
      $('ha-font-range').addEventListener('input', (e) => {
        w.haFontPx = parseInt(e.target.value);
        $('ha-font-val').textContent = w.haFontPx + 'px';
      });
    }
    // label size and color, graph range, change since midnight, custom unit / multiplier / decimals: an unset field is deleted so the widget stays exactly as it was
    const setOrDelete = (key, val) => { if (val === undefined || val === null || val === '' || (typeof val === 'number' && !Number.isFinite(val))) delete w[key]; else w[key] = val; };
    if ($('ha-label-px')) $('ha-label-px').addEventListener('input', (e) => { const n = parseInt(e.target.value, 10); setOrDelete('haLabelPx', n >= 6 && n <= 200 ? n : undefined); });
    if ($('ha-label-color')) $('ha-label-color').addEventListener('input', (e) => { w.haLabelColor = e.target.value; $('ha-label-color-state').textContent = e.target.value; });
    if ($('ha-label-color-reset')) $('ha-label-color-reset').addEventListener('click', () => { delete w.haLabelColor; $('ha-label-color-state').textContent = 'Automatic (the accent color)'; });
    if ($('ha-graph-range')) $('ha-graph-range').addEventListener('change', (e) => setOrDelete('haGraphRange', e.target.value === '24h' ? undefined : e.target.value));
    if ($('ha-today')) $('ha-today').addEventListener('change', (e) => setOrDelete('haToday', e.target.checked ? true : undefined));
    if ($('ha-unit-input')) $('ha-unit-input').addEventListener('input', (e) => setOrDelete('haUnit', e.target.value.trim().slice(0, 12)));
    if ($('ha-scale-input')) $('ha-scale-input').addEventListener('input', (e) => { const n = parseFloat(e.target.value); setOrDelete('haScale', Number.isFinite(n) && n !== 0 && n !== 1 ? n : undefined); });
    if ($('ha-decimals-input')) $('ha-decimals-input').addEventListener('input', (e) => { const n = parseInt(e.target.value, 10); setOrDelete('haDecimals', e.target.value !== '' && n >= 0 && n <= 6 ? n : undefined); });
  } else if (w.type === 'smarthomeDashboard') {
    drawWidgetSettingsPanel_Wire_smarthomeDashboard({ w });
  } else if (w.type === 'groupcontrol') {
    drawWidgetSettingsPanel_Wire_groupcontrol({ w });
  } else if (w.type === 'daycard') {
    drawWidgetSettingsPanel_Wire_daycard({ w });
  }

  if (isCalendarWidget) {
    populateSourceFilterList(w);
    populateFeedOpacityOverrideList(w);
    populateFeedLocationOverrideList(w);
    $('show-multiday-toggle').addEventListener('change', (e) => {
      w.showMultiDay = e.target.checked;
    });
    if ($('show-location-toggle')) {
      $('show-location-toggle').addEventListener('change', (e) => {
        const k = { minical: 'calShowLocation', agenda: 'agShowLocation', upcoming: 'upShowLocation', today: 'tdShowLocation' }[w.type];
        if (k) w[k] = e.target.checked;
        autoSaveLayout();
      });
    }
  }

  $('layer-front-btn').addEventListener('click', () => { bringToFront(w); });
  $('layer-back-btn').addEventListener('click', () => { sendToBack(w); });
  $('layer-up-btn').addEventListener('click', () => { moveLayer(w, 1); });
  $('layer-down-btn').addEventListener('click', () => { moveLayer(w, -1); });
  livePinUpdate();
}


// ── Recipes (Family Hub sub-tab): the screens are js/shared/recipes-ui.js, the same ones the phone Family Hub page uses ──
let _recipesUi = null;
async function renderRecipesFamilyTab() {
  const content = familyBody();
  content.innerHTML = '<div id="recipes-root"></div>';
  _recipesUi = RecipesUI.mount($('recipes-root'), {
    api: (path, init) => apiFetch(path, init),
    upload: (path, fd) => apiFetch(path, { method: 'POST', body: fd }),
    toast: (m) => showToast(m),
    undoToast: showUndoToast,
    afterCook: async (screenId) => {            // the same choice as for presentations: open the full-screen controller as the cooking starts
      if (typeof presWantsController !== 'function' || !presWantsController() || typeof openPresentController !== 'function') return;
      try { const all = await apiFetch('/api/screens'); if (Array.isArray(all)) presScreens = all; } catch { /* use what is loaded */ }
      openPresentController(screenId);
    },
  });
}

// Pick'em (Game Hub): the screen is js/shared/pickem-ui.js, the same one the phone Family Hub page uses.
let _pickemUi = null;
async function renderPickemFamilyTab() {
  const content = familyBody();
  content.innerHTML = '<div id="pickem-root"></div>';
  _pickemUi = PickemUI.mount($('pickem-root'), { api: (path, init) => apiFetch(path, init), toast: (m) => showToast(m) });
}

// Cook a planned recipe on a screen (from the Meals tab): pick the screen, start it at the recipe's own servings.
async function mpCook(recipeId) {
  let all = [];
  try { all = await apiFetch('/api/screens'); } catch {}
  const screens = (Array.isArray(all) ? all : []).filter(s => s.name && s.online && !String(s.device_id).startsWith('preview_'));
  if (!screens.length) { showToast('No screens are on right now. Connect a display and give it a name in Screens first.'); return; }
  showSheet(`<div style="padding:18px 18px 22px"><h3 style="margin:0 0 10px">Cook on a screen</h3>${screens.map(s => `<button class="btn mp-cook-pick" data-id="${escapeHtml(s.device_id)}" style="display:block;width:100%;text-align:left;margin:0 0 8px;background:var(--card);border:1px solid var(--border)">${phqIco('screen')} ${escapeHtml(s.name)}</button>`).join('')}<button class="btn" id="mp-cook-cancel" style="width:100%;margin-top:4px;background:transparent;border:1px solid var(--border)">Cancel</button></div>`);
  document.getElementById('mp-cook-cancel').addEventListener('click', closeSheet);
  document.querySelectorAll('.mp-cook-pick').forEach(b => b.addEventListener('click', async () => {
    closeSheet();
    const r = await apiFetch(`/api/screens/${encodeURIComponent(b.dataset.id)}/presentation`, { method: 'POST', body: JSON.stringify({ action: 'start', kind: 'recipe', id: recipeId }) }).catch(() => null);
    if (!r || r.error || r.__networkError || r.__authFailed || r.__parseError) { showToast((r && r.error) ? '❌ ' + r.error : '❌ The recipe could not be started on that screen.'); return; }
    showToast(r.delivered ? 'Started on the screen' : 'Saved. The screen starts when it next connects.');
  }));
}
