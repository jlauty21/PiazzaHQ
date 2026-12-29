// ── Family Hub tab (Chores/To-Do/Shopping subtabs) ──────────────────────────
// Chores/To-Do/Shopping used to each be their own top-level tab; consolidated
// into one "Family Hub" tab with subtabs, to cut down the number of tabs
// competing for space up top. renderChoresTab()/renderTodoTab()/
// renderShoppingTab() below are unchanged and still fully replace #content's
// innerHTML themselves (that's how they always worked). Each draws into familyBody(), the box under the tab row, so a page that redraws
// itself after a save never takes the row with it.
// The tab row: one line that scrolls sideways. The tabs used most (recent use counting more), or the ones chosen in "Arrange tabs", come first; the rest follow
// in their usual order. Kept per browser.
const FAMILY_TABS = [['chores', phqIco('broom'), 'Chores'], ['todo', phqIco('list'), 'To-Do'], ['shopping', phqIco('cart'), 'Shopping'], ['reminders', phqIco('bell'), 'Reminders'], ['board', phqIco('chat'), 'Board'], ['meals', phqIco('plate'), 'Meals'], ['recipes', phqIco('pan'), 'Recipes'], ['pickem', phqIco('trophy'), "Pick'em"]];
const FAMILY_PREF_KEY = 'family_hub_tabs_v1';
function familyPrefs() { try { return JSON.parse(localStorage.getItem(FAMILY_PREF_KEY) || 'null') || {}; } catch { return {}; } }
function saveFamilyPrefs(p) { try { localStorage.setItem(FAMILY_PREF_KEY, JSON.stringify(p)); } catch { /* not kept */ } }
const familyBarCapacity = () => (window.innerWidth < 560 ? 4 : 6);
function familyUseScore(uses, key) { const now = Date.now(); return ((uses && uses[key]) || []).reduce((s, t) => s + Math.pow(0.5, (now - t) / (10 * 86400000)), 0); }
function recordFamilyUse(key) { const p = familyPrefs(); p.uses = p.uses || {}; p.uses[key] = (p.uses[key] || []).concat(Date.now()).slice(-30); saveFamilyPrefs(p); }
function familyBarLayout(enabled, active, prefs) {
  const keys = FAMILY_TABS.map((t) => t[0]).filter((k) => enabled[k]);
  const cap = familyBarCapacity();
  if (keys.length <= cap) return { bar: keys, more: [], cap };
  const uses = (prefs && prefs.uses) || {};
  const byUse = (a, b) => familyUseScore(uses, b) - familyUseScore(uses, a) || keys.indexOf(a) - keys.indexOf(b);
  const manual = prefs && prefs.mode === 'manual' && Array.isArray(prefs.bar) && prefs.bar.some((k) => keys.includes(k));
  let pick = manual ? keys.filter((k) => prefs.bar.includes(k)).slice(0, cap) : keys.slice().sort(byUse).slice(0, cap);
  if (!pick.includes(active) && keys.includes(active)) {                  // the open tab takes the place of the one used least
    const drop = pick.slice().sort((a, b) => familyUseScore(uses, a) - familyUseScore(uses, b) || keys.indexOf(b) - keys.indexOf(a))[0];
    pick = pick.filter((k) => k !== drop).concat(active);
  }
  const bar = keys.filter((k) => pick.includes(k));
  return { bar, more: keys.filter((k) => !bar.includes(k)), cap };
}
// The order of the row. Worked out once per visit, so the tabs do not move about under your finger while you use them.
let _familyRow = { key: '', order: [] };
function familyRowOrder(enabled, prefs) {
  const key = JSON.stringify([enabled, prefs.mode || '', prefs.bar || [], familyBarCapacity()]);
  if (_familyRow.key !== key) { const lay = familyBarLayout(enabled, null, prefs); _familyRow = { key, order: lay.bar.concat(lay.more) }; }
  return _familyRow.order;
}
// Where a Family page draws itself: under the tab row (or in the whole page, when there is no row).
function familyBody() { return $('family-body') || $('content'); }
function openFamilyArrange(enabled, subtab) {
  const prefs = familyPrefs();
  const keys = FAMILY_TABS.map((t) => t[0]).filter((k) => enabled[k]);
  const cap = familyBarCapacity();
  const cur = familyBarLayout(enabled, null, prefs).bar;
  const auto = prefs.mode !== 'manual';
  showSheet(`<div style="padding:18px 18px 22px">
    <h3 style="margin:0 0 8px">Arrange tabs</h3>
    <label class="fa-row"><input type="radio" name="fa-mode" value="auto" ${auto ? 'checked' : ''}><span>Automatic: the tabs I use most come first</span></label>
    <label class="fa-row"><input type="radio" name="fa-mode" value="manual" ${auto ? '' : 'checked'}><span>I choose which tabs come first</span></label>
    <div id="fa-list" style="margin:10px 0 4px">${keys.map((k) => { const tab = FAMILY_TABS.find((x) => x[0] === k); return `<label class="fa-row"><input type="checkbox" class="fa-box" value="${k}" ${cur.includes(k) ? 'checked' : ''} ${auto ? 'disabled' : ''}><span>${tab[1]} ${tab[2]}</span></label>`; }).join('')}</div>
    <div style="font-size:12px;color:var(--muted);margin:0 0 14px"><span>You can choose up to</span> ${cap}</div>
    <button class="btn btn-primary" id="fa-done">Done</button>
  </div>`);
  const boxes = () => [...document.querySelectorAll('#chore-sheet .fa-box')];
  const sync = () => {
    const manual = document.querySelector('#chore-sheet input[name="fa-mode"][value="manual"]').checked;
    const on = boxes().filter((b) => b.checked).length;
    boxes().forEach((b) => { b.disabled = !manual || (!b.checked && on >= cap); });                 // so many fit without scrolling
  };
  document.querySelectorAll('#chore-sheet input[name="fa-mode"]').forEach((r) => r.addEventListener('change', sync));
  boxes().forEach((b) => b.addEventListener('change', sync));
  sync();
  document.getElementById('fa-done').addEventListener('click', () => {
    const manual = document.querySelector('#chore-sheet input[name="fa-mode"][value="manual"]').checked;
    const p = familyPrefs();
    p.mode = manual ? 'manual' : 'auto';
    if (manual) p.bar = boxes().filter((b) => b.checked).map((b) => b.value);
    saveFamilyPrefs(p);
    closeSheet();
    renderFamilySubtab(subtab, enabled);
  });
}
let familySubtab = 'chores';
async function renderFamilyHubTab() {
  try { familySubtab = localStorage.getItem('family_hub_subtab') || 'chores'; } catch {}
  const enabled = {
    chores: window._choresEnabled !== false,
    todo: !!window._todoEnabled,
    shopping: !!window._shoppingEnabled,
    reminders: window._remindersEnabled !== false,
    board: !!window._messageboardEnabled,
    meals: !!window._mealplanEnabled,
    recipes: window._recipesEnabled !== false,
    pickem: !!window._pickemEnabled,
  };
  if (!enabled[familySubtab]) {
    familySubtab = ['chores', 'todo', 'shopping', 'reminders', 'board', 'meals', 'recipes', 'pickem'].find(t => enabled[t]) || 'chores';
  }
  await renderFamilySubtab(familySubtab, enabled);
}
async function renderFamilySubtab(subtab, enabled) {
  familySubtab = subtab;
  try { localStorage.setItem('family_hub_subtab', subtab); } catch {}
  enabled = enabled || {
    chores: window._choresEnabled !== false,
    todo: !!window._todoEnabled,
    shopping: !!window._shoppingEnabled,
    reminders: window._remindersEnabled !== false,
    board: !!window._messageboardEnabled,
    meals: !!window._mealplanEnabled,
    recipes: window._recipesEnabled !== false,
    pickem: !!window._pickemEnabled,
  };
  const content = $('content');
  const order = familyRowOrder(enabled, familyPrefs());
  const tab = (k) => { const t = FAMILY_TABS.find((x) => x[0] === k); return `<button class="family-subtab ${subtab === k ? 'active' : ''}" data-subtab="${k}" ${subtab === k ? 'aria-current="page"' : ''}>${t[1]} ${t[2]}</button>`; };
  const kept = $('family-body') && $('family-body').dataset.sub === subtab ? $('family-body') : null;      // drawn again: the page stays until its new version is ready
  const at = content.querySelector('.family-subtabbar') ? content.querySelector('.family-subtabbar').scrollLeft : 0;
  if (kept) kept.remove();
  content.innerHTML = `
    <div class="family-subtabwrap">
      <div class="family-subtabbar">${order.map(tab).join('')}</div>
      ${order.length > familyBarCapacity() ? '<button class="family-arrange" title="Arrange tabs" aria-label="Arrange tabs">⋯</button>' : ''}
    </div>`;
  const body = kept || document.createElement('div');
  body.id = 'family-body'; body.dataset.sub = subtab;
  content.appendChild(body);
  const bar = content.querySelector('.family-subtabbar'), on = bar.querySelector('.active');
  bar.scrollLeft = at;
  if (on) { const left = on.offsetLeft - bar.offsetLeft; if (left < bar.scrollLeft + 24 || left + on.offsetWidth > bar.scrollLeft + bar.clientWidth - 24) bar.scrollLeft = left - (bar.clientWidth - on.offsetWidth) / 2; }
  bar.querySelectorAll('.family-subtab').forEach((btn) => btn.addEventListener('click', () => { recordFamilyUse(btn.dataset.subtab); renderFamilySubtab(btn.dataset.subtab, enabled); }));
  const arrange = content.querySelector('.family-arrange');
  if (arrange) arrange.addEventListener('click', () => openFamilyArrange(enabled, subtab));

  if (subtab === 'todo') await renderTodoTab();
  else if (subtab === 'shopping') await renderShoppingTab();
  else if (subtab === 'reminders') await renderRemindersFamilyTab();
  else if (subtab === 'board') await renderBoardFamilyTab();
  else if (subtab === 'meals') await renderMealsFamilyTab();
  else if (subtab === 'recipes') await renderRecipesFamilyTab();
  else if (subtab === 'pickem') await renderPickemFamilyTab();
  else await renderChoresTab();
}
// Shared by the settings-save handler and the initial page load (previously
// duplicated per-tab logic in both places, once for each of the three now-
// merged tabs) — updates the enabled-feature globals, shows/hides the whole
// Family Hub tab (only when NONE of the three are enabled — same "don't
// show a door to nothing" principle as the Family Hub app's own Home tab),
// and if currently viewing Family Hub with a subtab that just got disabled,
// re-renders onto whichever subtab is still available.
function updateFamilyHubVisibility(s) {
  s = s || {};
  window._choresEnabled = s.chores_enabled !== '0';
  window._todoEnabled = s.todo_enabled === '1';
  window._shoppingEnabled = s.shopping_enabled === '1';
  window._remindersEnabled = s.reminders_enabled !== '0';
  window._messageboardEnabled = s.messageboard_enabled === '1';
  window._mealplanEnabled = s.mealplan_enabled === '1';
  window._recipesEnabled = s.recipes_enabled !== '0';
  window._flightmapEnabled = s.flightmap_enabled === '1';
  // Pick'em (Game Hub) shows once Game Hub is on and someone follows a team: no door to nothing
  // The Settings auto-save passes only the form's own fields, which never include the followed teams, so a save must not read "no teams" and hide the tab: only a body that carries Game Hub's own keys decides it.
  if (s.gh_followed !== undefined || s.gh_enabled !== undefined) window._pickemEnabled = s.gh_enabled !== '0' && (() => { try { return JSON.parse(s.gh_followed || '[]').length > 0; } catch (e) { return false; } })();
  const enabled = { chores: window._choresEnabled, todo: window._todoEnabled, shopping: window._shoppingEnabled, reminders: window._remindersEnabled, board: window._messageboardEnabled, meals: window._mealplanEnabled, recipes: window._recipesEnabled, pickem: window._pickemEnabled };
  const anyEnabled = enabled.chores || enabled.todo || enabled.shopping || enabled.reminders || enabled.board || enabled.meals || enabled.recipes || enabled.pickem;
  const familyTabEl = document.getElementById('tab-family');
  if (familyTabEl) {
    familyTabEl.style.display = anyEnabled ? '' : 'none';
    if (!anyEnabled && familyTabEl.classList.contains('active')) {
      const calTab = document.querySelector('.tab[data-tab="calendars"]');
      if (calTab) calTab.click();
    } else if (familyTabEl.classList.contains('active') && !enabled[familySubtab]) {
      renderFamilySubtab(['chores', 'todo', 'shopping', 'reminders', 'board', 'meals', 'recipes', 'pickem'].find(t => enabled[t]), enabled);
    }
  }
}

// ── Getting-started checklist ──────────────────────────────────────────────
// Self-paced companion to the spotlight tour above — a few deeper, optional
// actions someone can tackle whenever, at their own pace, rather than
// crammed into a tour they'd likely click through without reading. Lives at
// the top of the Calendar tab (the default landing spot), host-only, and
// fully dismissible. Every item is tracked by explicit action (clicking "Go"
// or the checkmark itself) rather than inferring completion from possibly-
// stale or not-yet-loaded app data, which would be more fragile than useful.
const CHECKLIST_ITEMS = [
  { id: 'calendar', label: 'Connect your calendar',        tab: 'calendars' },
  { id: 'event',  label: 'Add your first event',           tab: 'calendars' },
  { id: 'theme',  label: 'Pick a theme',                    tab: 'layout' },
  { id: 'layout', label: 'Customize your layout',           tab: 'layout' },
  { id: 'remote', label: 'Set up remote access (optional)', tab: 'settings' },
];

function getChecklistDoneSet(doneStr) {
  return new Set((doneStr || '').split(',').filter(Boolean));
}

async function checklistCardHtml() {
  let s;
  try { s = await apiFetch('/api/settings'); } catch { return ''; }
  if (!s) return '';
  if (s.checklist_dismissed === '1') return '';
  if ((s.device_role || 'host') !== 'host') return '';
  const doneSet = getChecklistDoneSet(s.checklist_done);
  if (CHECKLIST_ITEMS.every(i => doneSet.has(i.id))) return ''; // nothing left to show

  return `<div class="getting-started-card" id="getting-started-card">
    <div class="gs-header">
      <span>Getting started</span>
      <button class="gs-dismiss" id="gs-dismiss" aria-label="Dismiss">×</button>
    </div>
    ${CHECKLIST_ITEMS.map(i => {
      const done = doneSet.has(i.id);
      return `<div class="gs-item${done ? ' done' : ''}">
        <span class="gs-check" data-toggle-id="${i.id}">✓</span>
        <span class="gs-label">${i.label}</span>
        ${done ? '' : `<button class="gs-go" data-go-tab="${i.tab}" data-go-id="${i.id}">Go</button>`}
      </div>`;
    }).join('')}
  </div>`;
}

async function toggleChecklistItem(id, forceDone) {
  let s;
  try { s = await apiFetch('/api/settings'); } catch { s = {}; }
  const doneSet = getChecklistDoneSet(s && s.checklist_done);
  if (forceDone === undefined) { doneSet.has(id) ? doneSet.delete(id) : doneSet.add(id); }
  else if (forceDone) doneSet.add(id); else doneSet.delete(id);
  const value = Array.from(doneSet).join(',');
  try { await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ checklist_done: value }) }); } catch {}
}

async function dismissChecklist() {
  try { await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ checklist_dismissed: '1' }) }); } catch {}
}

function wireChecklistCard() {
  const card = document.getElementById('getting-started-card');
  if (!card) return;
  card.querySelectorAll('[data-toggle-id]').forEach(el => {
    el.addEventListener('click', async () => {
      await toggleChecklistItem(el.dataset.toggleId);
      renderCalendarTab(); // re-render so the card reflects the change (or disappears once all done/dismissed)
    });
  });
  card.querySelectorAll('[data-go-tab]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      // Take them to the thing itself, not just its tab. The event is ticked off when one is really saved (see the save button in 02-formatting.js).
      const id = btn.dataset.goId;
      if (id === 'calendar') { openConnectCalendar(); return; }
      if (id === 'event') { calendarSubTab = 'events'; await renderCalendarTab(); openModal(); return; }
      await toggleChecklistItem(id, true);
      if (id === 'theme') { layoutSubTab = 'editor'; _layoutOpenThemeNext = true; }
      if (id === 'remote') _settingsOpenNext = 'Security';
      const targetTab = document.querySelector(`.tab[data-tab="${btn.dataset.goTab}"]`);
      if (targetTab) targetTab.click();
    });
  });
  if ($('gs-dismiss')) $('gs-dismiss').addEventListener('click', async () => {
    await dismissChecklist();
    renderCalendarTab();
  });
}

// ── Calendar tab (Events + Calendar Feeds, as sub-tabs) ──────────────────────
// Merged from two separate top-level tabs into one, with a small sub-tab bar —
// they're both calendar-data concerns (viewing/managing events vs. managing the
// feeds those events come from), and having them as two adjacent top-level tabs
// read as more of an artificial split than a real one.
let calendarSubTab = 'feeds'; // 'events' | 'feeds' — Calendar Feeds is the more
// commonly-needed starting point (adding/managing the actual sources events
// come from), and this default only matters on first load anyway — switching
// sub-tabs during a session just changes the variable, doesn't persist.
async function renderCalendarTab() {
  const checklistHtml = await checklistCardHtml();
  $('content').innerHTML = `
    <div class="subtab-bar">
      <button class="subtab-btn${calendarSubTab==='feeds'?' active':''}" data-subtab="feeds">Calendar Feeds</button>
      <button class="subtab-btn${calendarSubTab==='events'?' active':''}" data-subtab="events">Events</button>
    </div>
    ${checklistHtml}
    <div id="calendar-subtab-content"></div>
  `;
  wireChecklistCard();
  document.querySelectorAll('.subtab-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (calendarSubTab === btn.dataset.subtab) return;
      calendarSubTab = btn.dataset.subtab;
      await renderCalendarTab();
      // renderCalendarTab() just replaced #content's innerHTML wholesale, but
      // the element itself is the same node — its scroll position carries
      // over from whatever it was in the PREVIOUS sub-tab. If that was
      // scrolled down (e.g. partway through a long feed list), the new
      // sub-tab's content — including the sub-tab bar itself — could open
      // already scrolled past the top of the viewport, looking like it
      // "disappeared" rather than actually being there above the fold.
      // Awaiting renderCalendarTab() above matters here: it's what actually
      // replaces the content and (for Events) triggers its own internal
      // scroll-to-today behavior — resetting scroll before that finished
      // just got silently overwritten a moment later.
      const contentEl = $('content');
      if (contentEl) contentEl.scrollTop = 0;
    });
  });
  if (calendarSubTab === 'events') await renderEventsSubTab();
  else await renderCalendarsSubTab();
}

// ── Events sub-tab ────────────────────────────────────────────────────────────
// A searchable list of upcoming events from all sources. Each event can be hidden
// from the displays — a single occurrence, or (for recurring events) all future
// occurrences. Hidden events stay listed here (dimmed) so they can be restored.
let _eventsCache = [];
async function renderEventsSubTab() {
  $('calendar-subtab-content').innerHTML = `
    <div class="events-sticky-header">
      <div style="display:flex;gap:8px">
        <input class="form-input" id="events-search" placeholder="Search events…" autocomplete="off" style="flex:1;min-width:0">
        <button type="button" class="btn btn-primary" id="events-add-btn" style="width:auto;margin:0;padding:0 14px;font-size:14px;white-space:nowrap">Add event</button>
      </div>
      <div style="display:flex;gap:18px;align-items:center;margin-top:10px;flex-wrap:wrap">
        <label style="font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="events-show-hidden" style="width:18px;height:18px;accent-color:var(--accent)"> Show hidden
        </label>
        <label style="font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="events-show-past" style="width:18px;height:18px;accent-color:var(--accent)"> Show past
        </label>
        ${(PROFILES.length && activeProfile) ? `
        <label style="font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="events-mine-only" style="width:18px;height:18px;accent-color:var(--accent)"> <span class="notranslate" translate="no">${escapeHtml(i18n.t('{name} only').replace('{name}', () => activeProfile.name))}</span>
        </label>` : ''}
      </div>
    </div>
    <div id="events-list"><div style="color:var(--muted);font-size:13px;padding:8px">Loading events…</div></div>
  `;
  $('events-add-btn').addEventListener('click', () => openModal());
  $('events-search').addEventListener('input', () => renderEventsList());
  $('events-show-hidden').addEventListener('change', () => renderEventsList());
  $('events-show-past').addEventListener('change', () => loadEventsManage());
  if ($('events-mine-only')) {
    try { $('events-mine-only').checked = localStorage.getItem('events_mine_only') === '1'; } catch {}
    $('events-mine-only').addEventListener('change', () => {
      try { localStorage.setItem('events_mine_only', $('events-mine-only').checked ? '1' : '0'); } catch {}
      renderEventsList();
    });
  }
  await loadEventsManage();
}

// Fetches the manage-list, optionally including up to 2 years of past events.
let _eventsScrollToToday = false;
async function loadEventsManage(stay) {
  if (!stay) _eventsScrollToToday = true; // anchor the view on today after this (re)load, except after a change in the list itself
  const box = $('events-list');
  if (box && !stay) box.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:8px">Loading events…</div>`;
  const showPast = $('events-show-past')?.checked;
  let url = '/api/events-manage';
  if (showPast) {
    // ~2 years back so a full history is browsable.
    const d = new Date(); d.setDate(d.getDate() - 730);
    const from = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    url += `?from=${from}`;
  }
  try {
    _eventsCache = await apiFetch(url);
  } catch { _eventsCache = []; }
  renderEventsList();
}

function renderEventsList() {
  const box = $('events-list');
  if (!box) return;
  const q = ($('events-search')?.value || '').trim().toLowerCase();
  const showHidden = $('events-show-hidden')?.checked;
  const mineOnly = $('events-mine-only')?.checked && activeProfile;
  let list = _eventsCache.slice();
  if (q) list = list.filter(e => (e.title || '').toLowerCase().includes(q) || (e.feed_name || '').toLowerCase().includes(q));
  if (mineOnly) list = list.filter(e => Number(e.owner_profile_id) === Number(activeProfile.id) || (e.plan && [e.plan.to, e.plan.back].includes(activeProfile.name)));      // also what this person drives to

  // Group by date for readability.
  const visible = list.filter(e => showHidden || !(e.hidden_series || e.hidden_occurrence));
  if (!visible.length) {
    box.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:14px;text-align:center">${q ? 'No matching events.' : 'No upcoming events.'}</div>`;
    return;
  }
  const byDate = {};
  visible.forEach(e => { (byDate[e.date] = byDate[e.date] || []).push(e); });

  const todayStr = (()=>{ const n=new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; })();
  const sortedDates = Object.keys(byDate).sort();
  // The first date that is today or later — we anchor the scroll here so checking
  // "Show past" keeps the view on the current date, with older dates above to scroll up to.
  const anchorDate = sortedDates.find(d => d >= todayStr);

  box.innerHTML = sortedDates.map(date => {
    const d = new Date(date + 'T00:00:00');
    const dateLabel = d.toLocaleDateString((window.i18n && i18n.lang) || undefined, { weekday:'short', month:'short', day:'numeric' });
    const isAnchor = date === anchorDate;
    const rows = byDate[date].map(e => {
      const isHidden = e.hidden_series || e.hidden_occurrence;
      const time = e.start_time ? fmtTime(e.start_time) : 'All day';
      const owner = e.owner_profile_id != null ? profileById(e.owner_profile_id) : null;
      const dotColor = owner ? owner.color : e.color;
      const dot = dotColor ? `<span title="${owner ? escapeHtml(owner.name) : ''}" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${dotColor};flex-shrink:0"></span>` : '';
      const tags = [];
      if (owner) tags.push(`<span style="font-size:10px;color:var(--muted)">${escapeHtml(owner.name)}</span>`);
      if (e.location && (e.source === 'local' || e.show_location)) tags.push(`<span style="font-size:10px;color:var(--muted)">${phqIco('pin')} ${escapeHtml(e.location)}</span>`);
      if (e.repeat_rule) tags.push(`<span style="font-size:10px;color:var(--muted)">${phqIco('refresh')} <span>Repeats</span></span>`);
      if (e.hidden_series) tags.push('<span style="font-size:10px;color:var(--danger,#ff5d5d)">hidden (all)</span>');
      else if (e.hidden_occurrence) tags.push('<span style="font-size:10px;color:var(--danger,#ff5d5d)">hidden</span>');
      if (e.feed_name) tags.push(`<span style="font-size:10px;color:var(--muted)">${escapeHtml(e.feed_name)}</span>`);

      // Action buttons depend on current state + whether it's recurring.
      let actions = '';
      if (isHidden) {
        actions = `<button class="ev-action" data-act="show" data-key="${e.event_key}" data-date="${e.date}">Show</button>`;
      } else if (e.recurring) {
        actions = `
          <button class="ev-action" data-act="hide-occ" data-key="${e.event_key}" data-date="${e.date}" data-title="${(e.title||'').replace(/"/g,'&quot;')}">Hide this</button>
          <button class="ev-action danger" data-act="hide-series" data-key="${e.event_key}" data-title="${(e.title||'').replace(/"/g,'&quot;')}">Hide all</button>`;
      } else {
        actions = `<button class="ev-action" data-act="hide-occ" data-key="${e.event_key}" data-date="${e.date}" data-title="${(e.title||'').replace(/"/g,'&quot;')}">Hide</button>`;
      }
      return `
        <div class="ev-manage-row${isHidden ? ' dimmed' : ''}">
          <div class="ev-manage-main"${e.source === 'local' ? ` data-edit-id="${e.id}" data-day="${e.date}" role="button" tabindex="0" title="Edit Event"` : ''}>
            ${dot}
            <div style="min-width:0">
              <div class="ev-manage-title">${escapeHtml(e.title || '(untitled)')}</div>
              <div class="ev-manage-sub">${time}${tags.length ? ' · ' + tags.join(' · ') : ''}</div>
              ${phqPlan.line(e, fmtTime)}
            </div>
          </div>
          <div class="ev-manage-actions">${isHidden ? '' : `<button class="ev-action ev-plan${e.plan ? ' on' : ''}" data-plan="${escapeHtml(e.event_key)}" data-date="${e.date}" title="Getting there" aria-label="Getting there">${phqIco('car')}</button>`}${actions}</div>
        </div>`;
    }).join('');
    return `<div class="ev-date-group"${isAnchor ? ' id="ev-today-anchor"' : ''}><div class="ev-date-label">${dateLabel}</div>${rows}</div>`;
  }).join('');

  // Keep the view anchored on the current date so turning on "Show past" doesn't
  // jump to two years ago — past dates sit above, reachable by scrolling up. Only
  // do this on a fresh (re)load, not after a hide/show action, so we don't yank the
  // user back to today while they're reading older entries.
  if (_eventsScrollToToday) {
    _eventsScrollToToday = false;
    const anchorEl = document.getElementById('ev-today-anchor');
    if (anchorEl) anchorEl.scrollIntoView({ block: 'start' });
  }

  // An event made here (not one from a calendar you subscribe to) opens for editing when you tap it.
  box.querySelectorAll('[data-edit-id]').forEach(el => {
    const edit = () => { const ev = _eventsCache.find(x => x.source === 'local' && String(x.id) === el.dataset.editId && x.date === el.dataset.day); if (ev) openModal(ev); };
    el.addEventListener('click', edit);
    el.addEventListener('keydown', k => { if (k.key === 'Enter') edit(); });
  });

  // Who drives, when to leave, what to bring: for every event, also one from a calendar you subscribe to.
  box.querySelectorAll('.ev-plan').forEach(btn => btn.addEventListener('click', () => {
    const ev = _eventsCache.find(x => x.event_key === btn.dataset.plan && x.date === btn.dataset.date);
    if (ev) phqPlan.edit({ event: ev, fmt: fmtTime, toast: showToast, saved: () => { showToast('Saved'); loadEventsManage(true); }, get: (p) => apiFetch(p).catch(() => null),
      send: async (p, method, body) => { const r = await apiFetch(p, { method, body: JSON.stringify(body) }); if (saveFailed(r)) { showToast('❌ ' + ((r && r.error) || 'Not saved. Check the connection and try again.')); return null; } return r; } });
  }));

  // Wire action buttons.
  box.querySelectorAll('.ev-action[data-act]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const { act, key, date, title } = btn.dataset;
      if (act === 'show') {
        await apiFetch('/api/hidden-events', { method:'DELETE', body: JSON.stringify({ event_key: key }) });
        showToast('Event restored');
      } else if (act === 'hide-occ') {
        await apiFetch('/api/hidden-events', { method:'POST', body: JSON.stringify({ event_key: key, scope:'occurrence', date, title }) });
        showToast('Event hidden');
      } else if (act === 'hide-series') {
        if (!await appConfirm(`Hide "${title}" and all its future occurrences from every display?`)) return;
        await apiFetch('/api/hidden-events', { method:'POST', body: JSON.stringify({ event_key: key, scope:'series', title }) });
        showToast('All occurrences hidden');
      }
      await loadEventsManage();
    });
  });
}

// ── Calendars ─────────────────────────────────────────────────────────────────
async function renderCalendarsSubTab() {
  const feeds = await apiFetch('/api/feeds');
  const settings = await apiFetch('/api/settings');
  const masterOpacity = parseInt(settings.feed_default_opacity, 10) || 100;

  let html = `
    <div class="settings-card" style="margin-bottom:16px">
      <div class="settings-row" style="margin-bottom:0">
        <label>Master Opacity</label>
        <p style="font-size:11px;color:var(--muted);margin:-2px 0 8px">Applies to every calendar below, unless a specific one has its own "Use global default" turned off.</p>
        <div class="range-row">
          <input type="range" id="feed-master-opacity" min="10" max="100" step="5" value="${masterOpacity}">
          <span class="range-val" id="feed-master-opacity-val">${masterOpacity}%</span>
        </div>
      </div>
    </div>
    <div class="section-header" style="margin-top:4px">Subscribed Calendars</div>
  `;

  const feedSince = (t) => { const d = new Date(t.replace(' ', 'T') + 'Z'), lang = (window.i18n && i18n.lang) || undefined; return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(lang, { month: 'short', day: 'numeric' }); };
  if (feeds.length === 0) {
    html += `
      <div class="empty-state">
        <div class="emoji">${phqIco('signal')}</div>
        <p>No calendars added yet.<br>Pick yours below.</p>
      </div>`;
  } else {
    feeds.forEach(f => {
      const synced = f.last_synced
        ? 'Synced ' + new Date(f.last_synced + 'Z').toLocaleTimeString((window.i18n && i18n.lang) || undefined, {hour:'2-digit',minute:'2-digit'})
        : 'Never synced';
      const timedOn = f.color_timed === undefined ? true : f.color_timed !== 0;
      const showLocOn = f.show_location ? true : false;
      html += `
        <div class="event-card">
          <div class="event-color-bar feed-color-bar" data-id="${f.id}" data-color="${f.color}" style="background:${f.color};cursor:pointer" title="Tap to edit"></div>
          <div class="event-card-body feed-edit-toggle" data-id="${f.id}" style="cursor:pointer">
            <div class="event-card-title">${escapeHtml(f.name)}</div>
            <div class="event-card-sub">${synced} · ${f.enabled ? 'Active' : 'Paused'} · tap to edit</div>
            ${f.enabled && f.sync_error ? `<div class="feed-problem"><b>Not syncing${f.sync_error_at ? ` since ${feedSince(f.sync_error_at)}` : ''}</b><span>${escapeHtml(f.sync_error)}</span></div>` : ''}
          </div>
          <div class="event-card-actions">
            <button class="icon-btn sync-btn" data-id="${f.id}" title="Sync now">${phqIco('refresh')}</button>
            <button class="icon-btn del feed-del-btn" data-id="${f.id}" title="Remove">${phqIco('trash')}</button>
          </div>
        </div>
        <div class="feed-edit-panel" id="feed-edit-panel-${f.id}" style="display:none;background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:14px 16px;margin:-8px 0 12px">
          <div class="settings-row">
            <label>Calendar Name</label>
            <input class="form-input feed-edit-name" data-id="${f.id}" value="${(f.name||'').replace(/"/g,'&quot;')}">
          </div>
          <div class="settings-row">
            <label>${(f.url||'').startsWith('google:') ? 'Google calendar ("google:primary" is your main calendar)' : (f.url||'').startsWith('icloud:') ? 'iCloud calendar (picked from your account)' : 'iCal URL'}</label>
            <input class="form-input feed-edit-url" data-id="${f.id}" value="${(f.url||'').replace(/"/g,'&quot;')}" autocapitalize="none" autocorrect="off">
          </div>
          <div class="settings-row">
            <label>Color</label>
            <div class="color-picker feed-edit-colors" data-id="${f.id}" data-color="${f.color}">
              ${COLORS.map(c => `
                <div class="color-swatch feed-edit-swatch${c===f.color?' selected':''}" style="background:${c}" data-id="${f.id}" data-color="${c}"></div>
              `).join('')}
            </div>
            <div style="display:flex;align-items:center;gap:10px;margin-top:10px">
              <input type="color" class="feed-edit-custom" data-id="${f.id}" value="${f.color || '#4A90D9'}"
                style="width:36px;height:36px;border-radius:8px;border:1px solid var(--border);background:none;cursor:pointer;padding:0">
              <span style="font-size:12px;color:var(--muted)">Or pick any color</span>
            </div>
          </div>
          <div class="settings-row">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <label style="margin-bottom:0">Opacity</label>
              <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted);cursor:pointer">
                Use global default
                <input type="checkbox" class="feed-edit-use-global" data-id="${f.id}" ${(f.use_global_opacity===undefined||f.use_global_opacity)?'checked':''} style="width:16px;height:16px;accent-color:var(--accent)">
              </label>
            </div>
            <div class="range-row feed-edit-opacity-row" data-id="${f.id}" style="${(f.use_global_opacity===undefined||f.use_global_opacity)?'display:none':''}">
              <input type="range" class="feed-edit-opacity" data-id="${f.id}" min="10" max="100" step="5" value="${f.color_opacity ?? 100}">
              <span class="range-val feed-edit-opacity-val" data-id="${f.id}">${f.color_opacity ?? 100}%</span>
            </div>
            <p style="font-size:11px;color:var(--muted);margin-top:4px">Fades this calendar's color wherever it shows up — dots, pills, background tints — without affecting event text. On: follows the master slider at the top of this page. Off: set your own value for just this calendar.</p>
          </div>
          <div class="settings-row" style="display:flex;justify-content:space-between;align-items:center">
            <label style="margin-bottom:0">Color-code timed events</label>
            <input type="checkbox" class="feed-edit-timed" data-id="${f.id}" ${timedOn?'checked':''} style="width:20px;height:20px;accent-color:var(--accent)">
          </div>
          <p style="font-size:11px;color:var(--muted);margin-top:-4px">On: events with a specific time get a colored dot in this calendar's color. Off: only all-day events are color-coded.</p>
          <div class="settings-row" style="display:flex;justify-content:space-between;align-items:center">
            <label style="margin-bottom:0">Show location on the display</label>
            <input type="checkbox" class="feed-edit-showloc" data-id="${f.id}" ${showLocOn?'checked':''} style="width:20px;height:20px;accent-color:var(--accent)">
          </div>
          <p style="font-size:11px;color:var(--muted);margin-top:-4px">On: each event's location (e.g. the venue or address from the calendar) shows under its title in the agenda and event views. Leave off for calendars where the location would just be clutter.</p>
          <button class="btn btn-primary feed-edit-save" data-id="${f.id}" style="margin-top:8px">Save Changes</button>
        </div>`;
    });
  }

  html += `
    <div class="section-header">Add a Calendar</div>
    <div class="calsvc-list" style="margin-bottom:18px">${calServiceRows('data-cal-svc')}</div>
    <div class="settings-card">
      <div class="settings-row">
        <label>Calendar Name</label>
        <input class="form-input" id="feed-name" placeholder="e.g. Family, Work, Sarah">
      </div>
      <div class="settings-row">
        <label>iCal URL</label>
        <input class="form-input" id="feed-url" placeholder="webcal:// or https://" autocapitalize="none" autocorrect="off">
      </div>
      <div class="settings-row">
        <label>Color</label>
        <div class="color-picker" id="feed-color-picker"></div>
        <div style="display:flex;align-items:center;gap:10px;margin-top:10px">
          <input type="color" id="feed-color-custom" style="width:36px;height:36px;border-radius:8px;border:1px solid var(--border);background:none;cursor:pointer;padding:0">
          <span style="font-size:12px;color:var(--muted)">Or pick any color</span>
        </div>
      </div>
    </div>


    <button class="btn btn-primary" id="feed-add-btn">Add Calendar</button>

    <div class="settings-card" id="gcal-add-card" style="display:none;margin-top:24px"></div>
    <div class="settings-card" id="icloud-add-card" style="display:none;margin-top:24px"></div>
  `;

  $('calendar-subtab-content').innerHTML = html;
  calServiceWire($('calendar-subtab-content'), 'data-cal-svc');

  if ($('feed-master-opacity')) {
    $('feed-master-opacity').addEventListener('input', (e) => {
      $('feed-master-opacity-val').textContent = e.target.value + '%';
    });
    // Saves on 'change' (once, when the drag settles), not on every 'input'
    // tick — this is a global setting saved via a direct PUT /api/settings,
    // not the per-widget layout autosave, so there's no batched "Save"
    // button elsewhere in this section to rely on instead.
    $('feed-master-opacity').addEventListener('change', async (e) => {
      await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ feed_default_opacity: e.target.value }) });
      showToast('Master opacity updated ✓');
    });
  }

  // Color picker for feed
  let feedColor = COLORS[4]; // purple default
  function buildFeedColorPicker() {
    const cp = $('feed-color-picker');
    cp.innerHTML = COLORS.map(c => `
      <div class="color-swatch${c===feedColor?' selected':''}" style="background:${c}" data-color="${c}"></div>
    `).join('');
    cp.querySelectorAll('.color-swatch').forEach(sw => {
      sw.addEventListener('click', () => { feedColor = sw.dataset.color; buildFeedColorPicker(); });
    });
    const customInput = $('feed-color-custom');
    if (customInput) {
      customInput.value = feedColor;
      // Guarded — this whole subtab redraws via innerHTML on various actions,
      // but buildFeedColorPicker() itself can also be called again (from a
      // swatch click) without a fresh redraw, and re-attaching to the same
      // persistent native input each time would stack duplicate listeners.
      if (!customInput._wired) {
        customInput._wired = true;
        customInput.addEventListener('input', (e) => { feedColor = e.target.value; });
        customInput.addEventListener('change', () => { buildFeedColorPicker(); });
      }
    }
  }
  buildFeedColorPicker();

  // Sync button
  document.querySelectorAll('.sync-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.innerHTML = phqIco('wait');
      btn.disabled = true;
      try {
        const r = await apiFetch(`/api/feeds/${btn.dataset.id}/sync`, { method: 'POST' });
        // apiFetch resolves even on server error responses (it doesn't throw on
        // non-2xx), so the failure case has to be checked explicitly here rather
        // than relying on a catch block — that previously meant sync failures
        // always showed a generic "Sync failed" with the real reason discarded.
        if (r.error) showToast('Sync failed: ' + r.error, 6000);
        else showToast(`Synced — ${r.events_imported} events`);
      } catch { showToast('Sync failed — could not reach the server'); }
      renderCalendarsSubTab();
    });
  });

  // Delete feed
  document.querySelectorAll('.feed-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!await appConfirm('Remove this calendar?')) return;
      await apiFetch(`/api/feeds/${btn.dataset.id}`, { method: 'DELETE' });
      cachedFeeds = null; // invalidate so the Layout tab's source filter picks up the change
      showToast('Calendar removed');
      renderCalendarsSubTab();
      loadEvents();
    });
  });

  // Tap a calendar's color bar or body to expand its edit panel
  function toggleFeedEditPanel(id) {
    const panel = $(`feed-edit-panel-${id}`);
    if (!panel) return;
    const isOpen = panel.style.display !== 'none';
    document.querySelectorAll('.feed-edit-panel').forEach(p => p.style.display = 'none');
    panel.style.display = isOpen ? 'none' : 'block';
  }
  document.querySelectorAll('.feed-color-bar').forEach(bar => {
    bar.addEventListener('click', () => toggleFeedEditPanel(bar.dataset.id));
  });
  document.querySelectorAll('.feed-edit-toggle').forEach(body => {
    body.addEventListener('click', () => toggleFeedEditPanel(body.dataset.id));
  });

  // Color swatch selection within an edit panel (visual only until Save is tapped)
  document.querySelectorAll('.feed-edit-swatch').forEach(sw => {
    sw.addEventListener('click', () => {
      const picker = sw.closest('.feed-edit-colors');
      picker.querySelectorAll('.feed-edit-swatch').forEach(s => s.classList.remove('selected'));
      sw.classList.add('selected');
      picker.dataset.color = sw.dataset.color;
      const customInput = document.querySelector(`.feed-edit-custom[data-id="${sw.dataset.id}"]`);
      if (customInput) customInput.value = sw.dataset.color;
    });
  });
  // Custom color input: kept in sync via the picker container's own
  // data-color, read at Save time below — NOT via the swatches' .selected
  // class, since a genuinely custom color won't match any swatch and would
  // otherwise silently be lost (no swatch would ever have .selected).
  document.querySelectorAll('.feed-edit-custom').forEach(input => {
    input.addEventListener('input', (e) => {
      const picker = document.querySelector(`.feed-edit-colors[data-id="${e.target.dataset.id}"]`);
      if (picker) {
        picker.dataset.color = e.target.value;
        picker.querySelectorAll('.feed-edit-swatch').forEach(s => s.classList.remove('selected'));
      }
    });
  });
  // Opacity and "Use global default" now auto-save on their own, separately
  // from the rest of this panel (name/URL/color/color-code toggle, still
  // gated behind the explicit Save Changes button below — a URL change in
  // particular triggers a feed re-fetch, which isn't something to fire on
  // every keystroke). This was the actual root of a long back-and-forth: an
  // opacity change looked like it should be live (the label/row visibility
  // update instantly) but silently did nothing until Save Changes was
  // tapped, unlike the per-widget override list and master slider
  // elsewhere, which already auto-save. Debounced 500ms for the slider,
  // matching autoSaveLayout()'s own debounce elsewhere in this file — the
  // checkbox saves immediately since a toggle is a single discrete action,
  // not a continuous drag.
  let _feedOpacityAutoSaveTimer = null;
  function autoSaveFeedOpacity(id, body) {
    clearTimeout(_feedOpacityAutoSaveTimer);
    _feedOpacityAutoSaveTimer = setTimeout(async () => {
      const r = await apiFetch(`/api/feeds/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      cachedFeeds = null; // invalidate so widgets pick up the change
      if (r && r.error) showToast('Error: ' + r.error, 6000);
    }, 500);
  }
  document.querySelectorAll('.feed-edit-opacity').forEach(input => {
    input.addEventListener('input', (e) => {
      const val = document.querySelector(`.feed-edit-opacity-val[data-id="${e.target.dataset.id}"]`);
      if (val) val.textContent = e.target.value + '%';
      autoSaveFeedOpacity(e.target.dataset.id, { color_opacity: parseInt(e.target.value, 10) });
    });
  });
  document.querySelectorAll('.feed-edit-use-global').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const row = document.querySelector(`.feed-edit-opacity-row[data-id="${e.target.dataset.id}"]`);
      if (row) row.style.display = e.target.checked ? 'none' : '';
      const body = { use_global_opacity: e.target.checked };
      // Unchecking reveals the slider at whatever value it already shows —
      // save that in the SAME request rather than leaving it stale until
      // the slider itself is touched.
      if (!e.target.checked) {
        const slider = document.querySelector(`.feed-edit-opacity[data-id="${e.target.dataset.id}"]`);
        if (slider) body.color_opacity = parseInt(slider.value, 10);
      }
      autoSaveFeedOpacity(e.target.dataset.id, body);
    });
  });

  // Save all edits for a calendar at once
  document.querySelectorAll('.feed-edit-save').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const name = document.querySelector(`.feed-edit-name[data-id="${id}"]`).value.trim();
      let url = document.querySelector(`.feed-edit-url[data-id="${id}"]`).value.trim();
      const picker = document.querySelector(`.feed-edit-colors[data-id="${id}"]`);
      const color = picker ? picker.dataset.color : undefined;
      const opacitySlider = document.querySelector(`.feed-edit-opacity[data-id="${id}"]`);
      const color_opacity = opacitySlider ? parseInt(opacitySlider.value, 10) : undefined;
      const useGlobalCb = document.querySelector(`.feed-edit-use-global[data-id="${id}"]`);
      const use_global_opacity = useGlobalCb ? useGlobalCb.checked : undefined;
      const color_timed = document.querySelector(`.feed-edit-timed[data-id="${id}"]`).checked;
      const showLocCb = document.querySelector(`.feed-edit-showloc[data-id="${id}"]`);
      const show_location = showLocCb ? showLocCb.checked : undefined;
      if (!name || !url) { showToast('Name and URL are required'); return; }
      url = url.replace(/^webcal:\/\//i, 'https://');
      btn.textContent = 'Saving…';
      btn.disabled = true;
      const r = await apiFetch(`/api/feeds/${id}`, {
        method: 'PUT', body: JSON.stringify({ name, url, color, color_opacity, use_global_opacity, color_timed, show_location }),
      });
      cachedFeeds = null; // invalidate so widgets pick up changes
      if (r.error) {
        showToast('Error: ' + r.error, 6000);
        btn.textContent = 'Save Changes'; btn.disabled = false;
      } else if (r.sync_warning) {
        showToast('Saved, but sync failed: ' + r.sync_warning, 6000);
        renderCalendarsSubTab(); loadEvents();
      } else {
        showToast('Calendar updated ✓');
        renderCalendarsSubTab(); loadEvents();
      }
    });
  });

  // Add feed
  $('feed-add-btn').addEventListener('click', async () => {
    const name = $('feed-name').value.trim();
    let url  = $('feed-url').value.trim();
    if (!name || !url) { showToast('Name and URL are required'); return; }
    // Convert webcal:// → https://
    url = url.replace(/^webcal:\/\//i, 'https://');

    // Very common mistake: pasting the calendar.google.com/calendar/u/0?cid=...
    // link (Google's "share this calendar" / browser address-bar link) instead of
    // the actual iCal feed URL. That link opens the web app and requires a Google
    // login — it never returns calendar data, so it would otherwise fail with a
    // generic "didn't look like a calendar file" error that doesn't explain why.
    // Catch it here with the specific fix instead. A real iCal feed URL's path
    // always contains "/ical/" and ends in ".ics"; the web-UI link never does.
    try {
      const parsed = new URL(url);
      if (parsed.hostname === 'calendar.google.com' && !/\/ical\//i.test(parsed.pathname) && !/\.ics$/i.test(parsed.pathname)) {
        showToast('That looks like a link to open Google Calendar in your browser, not the calendar\u2019s iCal feed. In Google Calendar, go to Settings → pick the calendar in the left list → scroll to "Secret address in iCal format" → copy that URL instead (it ends in .ics).', 9000);
        return;
      }
    } catch { /* not a parseable URL at all — let the normal add-flow surface that */ }

    $('feed-add-btn').textContent = 'Subscribing…';
    $('feed-add-btn').disabled = true;
    try {
      const r = await apiFetch('/api/feeds', {
        method: 'POST',
        body: JSON.stringify({ name, url, color: feedColor })
      });
      if (r.error) {
        showToast('Error: ' + r.error);
      } else if (r.sync_warning) {
        // Feed was added, but the first sync didn't succeed — surface this
        // clearly rather than showing a generic success toast, since otherwise
        // the calendar silently shows zero events with no indication why.
        showToast('Calendar added, but sync failed: ' + r.sync_warning, 6000);
        cachedFeeds = null; loadEvents();
      } else {
        cachedFeeds = null; showToast('Calendar added ✓'); loadEvents();
      }
    } catch { showToast('Failed to add calendar'); }
    renderCalendarsSubTab();
  });
  renderGoogleAddCard(() => feedColor);
  renderIcloudAddCard(() => feedColor, feeds);
}

// ── Add a calendar straight from the connected Google account (Calendars -> Add a Calendar) ─────────────────────────
// A feed whose address is google:<calendar id> is read through the Google sign-in this device already uses to push
// events out - no private link to paste, and it keeps itself up to date. The sign-in can read a calendar it is given the
// id of but cannot list the account's calendars, so the main calendar is one click and any other is added by its id.
async function renderGoogleAddCard(getColor) {
  const card = document.getElementById('gcal-add-card');
  if (!card) return;
  let g = null;
  try { g = await apiFetch('/api/google-settings'); } catch { g = null; }
  if (!g || g.error || g.__authFailed || !document.getElementById('gcal-add-card')) return;   // not available here: leave it hidden
  card.style.display = '';
  if (!g.google_connected) { card.style.display = 'none'; return; }                          // the Google button above signs in
  card.innerHTML = `
    <div class="settings-row">
      <label>Add from your Google account</label>
      <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Connected as ${escapeHtml(g.google_account_email || 'your Google account')}. No link to paste, and it stays up to date.</div>
      <input class="form-input" id="gcal-name" placeholder="Calendar name, e.g. Family">
    </div>
    <div class="settings-row">
      <label>Calendar id (optional)</label>
      <input class="form-input" id="gcal-id" placeholder="Leave empty for your main calendar" autocapitalize="none" autocorrect="off" spellcheck="false">
      <div style="font-size:11px;color:var(--muted);margin-top:4px">For another calendar, paste its id: in Google Calendar open Settings, pick the calendar, then "Integrate calendar". It looks like name@group.calendar.google.com. It uses the color picked above.</div>
    </div>
    <button class="btn btn-primary" id="gcal-add-btn" type="button">Add from Google</button>`;
  document.getElementById('gcal-add-btn').addEventListener('click', async () => {
    const btn = document.getElementById('gcal-add-btn');
    const name = document.getElementById('gcal-name').value.trim() || 'Google Calendar';
    const id = document.getElementById('gcal-id').value.trim();
    if (id && !/^[A-Za-z0-9._@+=%-]{1,200}$/.test(id)) { showToast("That calendar id doesn't look right."); return; }
    btn.textContent = 'Adding\u2026'; btn.disabled = true;
    try {
      const r = await apiFetch('/api/feeds', { method: 'POST', body: JSON.stringify({ name, url: 'google:' + (id ? encodeURIComponent(id) : 'primary'), color: getColor() }) });
      if (r.error) showToast('Error: ' + r.error, 6000);
      else if (r.sync_warning) showToast('Calendar added, but sync failed: ' + r.sync_warning, 7000);
      else showToast('Calendar added \u2713');
    } catch { showToast('Failed to add calendar'); }
    cachedFeeds = null; loadEvents(); renderCalendarsSubTab();
  });
}

// ── Add a calendar straight from the connected iCloud account (Calendars -> Add a Calendar) ──────────────────────
// A feed whose address is icloud:<calendar collection URL> is read over CalDAV with the Apple ID + app-specific password
// already saved for pushing events to iCloud (push does not have to be switched on). Apple has no sign-in button for
// calendars, so those two are what "signing in" means here. The calendars come from the same discovery the push settings
// use, so people pick from a list instead of pasting anything.
async function renderIcloudAddCard(getColor, feeds) {
  const card = document.getElementById('icloud-add-card');
  if (!card) return;
  let c = null;
  try { c = await apiFetch('/api/caldav-settings'); } catch { c = null; }
  if (!c || c.error || c.__authFailed || !document.getElementById('icloud-add-card')) return;   // not available here: leave it hidden
  card.style.display = '';
  if (!c.icloud_username || !c.icloud_app_password_set) { card.style.display = 'none'; return; }   // the iCloud button above asks for them
  const have = new Set((feeds || []).map((f) => f.url));
  let list = Array.isArray(c.icloud_calendars) ? c.icloud_calendars.filter((x) => x && x.url && x.name) : [];
  const draw = (msg) => {
    card.innerHTML = `
      <div class="settings-row">
        <label>Add from your iCloud account</label>
        <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Signed in as ${escapeHtml(c.icloud_username)}. Pick a calendar: no link to paste, and it stays up to date.</div>
        ${list.length ? list.map((x, i) => `
          <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--border)">
            <div style="flex:1;font-size:14px">${escapeHtml(x.name)}</div>
            <button type="button" class="btn icloud-add" data-i="${i}" ${have.has('icloud:' + x.url) ? 'disabled' : ''} style="padding:6px 14px">${have.has('icloud:' + x.url) ? 'Added' : 'Add'}</button>
          </div>`).join('') : '<div style="font-size:13px;color:var(--muted)">No calendars listed yet.</div>'}
        <div style="margin-top:10px"><button type="button" class="btn" id="icloud-find" style="padding:6px 14px">${list.length ? 'Refresh the list' : 'Find my calendars'}</button></div>
        <div id="icloud-msg" style="font-size:12px;margin-top:8px;color:var(--muted)">${msg ? escapeHtml(msg) : ''}</div>
      </div>`;
    card.querySelectorAll('.icloud-add').forEach((b) => b.addEventListener('click', async () => {
      const x = list[Number(b.dataset.i)];
      b.disabled = true; b.textContent = 'Adding\u2026';
      try {
        const r = await apiFetch('/api/feeds', { method: 'POST', body: JSON.stringify({ name: x.name, url: 'icloud:' + x.url, color: getColor() }) });
        if (r.error) showToast('Error: ' + r.error, 6000);
        else if (r.sync_warning) showToast('Calendar added, but sync failed: ' + r.sync_warning, 7000);
        else showToast('Calendar added \u2713');
      } catch { showToast('Failed to add calendar'); }
      cachedFeeds = null; loadEvents(); renderCalendarsSubTab();
    }));
    const find = document.getElementById('icloud-find');
    if (find) find.addEventListener('click', async () => {
      find.disabled = true; find.textContent = 'Looking\u2026';
      let r = null;
      try { r = await apiFetch('/api/caldav/discover', { method: 'POST', body: JSON.stringify({ username: c.icloud_username }) }); } catch { r = null; }
      if (r && r.ok && Array.isArray(r.calendars)) {
        list = r.calendars.filter((x) => x && x.url && x.name);
        try { await apiFetch('/api/caldav-settings', { method: 'PUT', body: JSON.stringify({ icloud_calendars: list }) }); } catch {}
        draw(list.length ? '' : 'iCloud answered, but no calendars were found.');
      } else {
        draw((r && r.error) ? r.error : 'Could not reach iCloud. Check the Apple ID and app-specific password in Settings.');
      }
    });
  };
  draw('');
}

// ── Photos ────────────────────────────────────────────────────────────────────
// The Photos tab is an accordion: your photos first, then one section per photo source, each with a one-line status in its header. The open section is remembered
// while you work in it (every action re-draws the tab), and tapping a header opens that one and closes the others.
var photosOpenSection = 'ph-mine';
var photosImChoosing = false;
async function renderPhotos() {
  if (typeof photosSubtab === 'function' && photosSubtab() === 'presentations') return renderPresentations();   // the Photos / Presentations switch
  const photos = await apiFetch('/api/photos');
  let album = null;
  try { album = await apiFetch('/api/photo-album'); } catch (e) { album = null; }
  let gp = null;
  try { gp = await apiFetch('/api/google-photos'); } catch (e) { gp = null; }

  // iCloud shared-album card — paste a public shared-album link and the hub
  // pulls those photos into the shared library (tagged "icloud"), re-checking
  // on a timer. Host-only feature; a slave just proxies these calls.
  let albumCard = '';
  if (album) {
    const connected = !!album.connected;
    const last = album.last_sync ? new Date(album.last_sync) : null;
    const lastTxt = last && !isNaN(last) ? last.toLocaleString((window.i18n && i18n.lang) || undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never';
    let status = '';
    if (connected) {
      status = `<div style="font-size:12px;color:var(--muted);margin-top:8px">`
        + `${album.count} photo${album.count === 1 ? '' : 's'} imported · last checked ${lastTxt}`
        + (album.syncing ? ' · <span style="color:var(--accent)">syncing now…</span>' : '')
        + (album.last_error ? `<br><span style="color:#c0392b">Last error: ${String(album.last_error).replace(/</g, '&lt;')}</span>` : '')
        + `</div>`;
    }
    albumCard = `
    <div>
      <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:4px">
        How it works
        ${infoBtn('On an iPhone/iPad: open the shared album in Photos → the people icon → "Public Website" (turn it on) → "Share Link". Paste that <b>icloud.com/sharedalbum/…</b> link here. The hub copies new photos from that album into this library automatically. HEIC photos are skipped (browsers can\'t show them) — turn on "Most Compatible" in iPhone Settings → Camera → Formats if that\'s a problem.')}
      </div>
      <p style="font-size:12px;color:var(--muted);margin:0 0 10px">Photos added to a public iCloud shared album show up here on their own, tagged <b>icloud</b>.</p>
      <input class="form-input" id="album-url" placeholder="https://www.icloud.com/sharedalbum/#…" value="${(album.url || '').replace(/"/g, '&quot;')}" style="margin:0 0 8px">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn-mini" id="album-save-btn" style="background:var(--accent);color:#fff;border-color:var(--accent)">${connected ? 'Update link' : 'Connect'}</button>
        ${connected ? `<button class="btn-mini" id="album-sync-btn">Sync now</button>` : ''}
        ${connected ? `<button class="btn-mini" id="album-disconnect-btn" style="color:#c0392b">Disconnect</button>` : ''}
      </div>
      ${status}
    </div>`;
  }

  // Google Photos card — Google only lets apps read photos the person picks, so this is "Pick photos" (opens Google's own picker), not a live sync.
  let gpCard = '';
  if (gp) {
    const esc = (t) => String(t || '').replace(/</g, '&lt;');
    const btnAcc = 'background:var(--accent);color:#fff;border-color:var(--accent)';
    let body;
    if (!gp.configured) {
      body = '<p style="font-size:12px;color:var(--muted);margin:0">Add your Google Client ID and Secret first (Settings → Push to Google Calendar). The same ones work here.</p>';
    } else if (!gp.connected) {
      body = '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="gp-connect-btn" style="' + btnAcc + '">Connect Google Photos</button></div><div id="gp-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>';
    } else {
      const last = gp.last_import ? new Date(gp.last_import) : null;
      const lastTxt = last && !isNaN(last) ? last.toLocaleString((window.i18n && i18n.lang) || undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never';
      body = `<div style="font-size:12px;color:var(--muted);margin-bottom:8px"><span>Connected as</span> ${esc(gp.email || 'your Google account')} · <span>${gp.count} photo${gp.count === 1 ? '' : 's'} imported</span> · <span>last picked</span> ${lastTxt}</div>`
        + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="gp-pick-btn" style="' + btnAcc + '">' + (gp.session ? 'Open the picker again' : 'Pick photos') + '</button>'
        + '<button class="btn-mini" id="gp-disconnect-btn">Disconnect</button>'
        + (gp.count ? '<button class="btn-mini" id="gp-remove-btn" style="color:#c0392b">Remove imported photos</button>' : '') + '</div>'
        + '<div id="gp-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>'
        + (gp.last_error ? `<div style="font-size:12px;color:#c0392b;margin-top:6px"><span>Last error:</span> ${esc(gp.last_error)}</div>` : '');
    }
    gpCard = '<div>'
      + '<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:4px">How it works '
      + infoBtn('Google only lets apps see the photos you choose. Tap <b>Pick photos</b>, choose what you want in Google\'s own picker, and tap Done — those photos are copied into this library (tagged <b>google-photos</b>). To add more later, tap Pick photos again. It does not keep itself in sync with your Google library.')
      + '</div><p style="font-size:12px;color:var(--muted);margin:0 0 10px">Choose photos from your Google Photos library and copy them here.</p>' + body + '</div>';
  }

  // Google Photos shared-album card (EXPERIMENTAL) — paste an album's share link once; the host re-reads it on a timer and copies new photos in (src/google-album.js).
  let ga = null;
  try { ga = await apiFetch('/api/google-album'); } catch (e) { ga = null; }
  let gaCard = '';
  let im = null;
  try { im = await apiFetch('/api/immich'); } catch (e) { im = null; }
  let gaScreens = [];
  if ((ga && !ga.error && ga.connected) || (im && !im.error && im.album_id)) { try { const sc = await apiFetch('/api/screens'); gaScreens = (Array.isArray(sc) ? sc : []).filter((x) => x.online && !String(x.device_id).startsWith('preview_')).map((x) => ({ ...x, name: x.name || x.assigned_display_name || 'This screen' })); /* a screen nobody has named yet is still a screen */ } catch (e) { gaScreens = []; } }
  if (ga && !ga.error) {
    const gx = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const accBtn = 'background:var(--accent);color:#fff;border-color:var(--accent)';
    let gabody;
    if (!ga.connected) {
      gabody = '<input class="form-input" id="ga-url" placeholder="https://photos.app.goo.gl/…" style="margin:0 0 8px">'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="ga-save" style="' + accBtn + '">Connect</button></div>'
        + '<div id="ga-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>';
    } else {
      const last = ga.last_sync ? new Date(ga.last_sync) : null;
      const lastTxt = last && !isNaN(last) ? last.toLocaleString((window.i18n && i18n.lang) || undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never';
      gabody = '<div style="font-size:12px;color:var(--muted);margin-bottom:8px">' + (ga.title ? '<b>' + gx(ga.title) + '</b> · ' : '') + ga.count + ' photo' + (ga.count === 1 ? '' : 's') + ' copied · last checked ' + lastTxt + (ga.syncing ? ' · <span style="color:var(--accent)">checking now…</span>' : '') + '</div>'
        + (ga.last_error ? '<div style="font-size:12px;color:#c0392b;margin-bottom:8px">' + gx(ga.last_error) + '</div>' : '')
        + (ga.more_pages ? '<div style="font-size:12px;color:var(--muted);margin-bottom:8px">This album is big: only the first part of it is read.</div>' : '')
        + '<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;margin:8px 0;cursor:pointer"><input type="checkbox" id="ga-approve"' + (ga.approve ? ' checked' : '') + ' style="margin-top:3px"><span>I look at new photos first (they stay out of the slideshow until I add them)</span></label>'
        + '<div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin:10px 0"><div style="font-weight:600;font-size:13px;margin-bottom:6px">' + phqIco('play') + ' Show this album on a screen</div>'
        + (gaScreens.length
          ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><select class="form-input" id="ga-screen" style="width:auto;margin:0">' + gaScreens.map((x) => '<option value="' + gx(x.device_id) + '">' + gx(x.name) + '</option>').join('') + '</select>'
            + '<select class="form-input" id="ga-secs" style="width:auto;margin:0" title="Seconds each photo stays up">' + [5, 10, 15, 30, 60].map((n) => '<option value="' + n + '"' + (Number(ga.seconds) === n ? ' selected' : '') + '>' + `${n} sec per photo` + '</option>').join('') + '</select>'
            + '<button class="btn-mini" id="ga-start" style="' + accBtn + '">' + phqIco('play') + ' Start</button><button class="btn-mini" id="ga-stop">■ Stop</button></div>'
            + '<div style="font-size:12px;color:var(--muted);margin-top:6px">Shows every photo in the album, plus photos guests added with the QR code once you have approved them. If guest upload is on, the QR code appears on that screen too.</div><div style="font-size:12px;color:var(--muted);margin-top:4px">It also appears under Presentations as a playlist.</div>'
          : '<div style="font-size:12px;color:var(--muted)">No screen is online right now. When one is, you can start the album on it here.</div>')
        + '</div>'
        + (ga.waiting ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0"><span style="font-size:13px;font-weight:600">' + ga.waiting + ' photo' + (ga.waiting === 1 ? '' : 's') + ' waiting for you</span><button class="btn-mini" id="ga-approve-all" style="' + accBtn + '">Add all to the slideshow</button></div>' : '')
        + '<input class="form-input" id="ga-url" value="' + gx(ga.url) + '" style="margin:8px 0;font-size:12px">'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="ga-save">Update link</button><button class="btn-mini" id="ga-sync">Check now</button><button class="btn-mini" id="ga-off" style="color:#c0392b">Disconnect</button></div>'
        + '<div id="ga-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>';
    }
    gaCard = '<div id="ga-card">'
      + '<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:4px">How it works '
      + infoBtn('In Google Photos open the album, tap <b>Share</b>, then <b>Create link</b>, and paste that link here once. Photos added to the album (by you or by guests) are copied into this library by themselves, about every 10 minutes, and a photo taken out of the album is removed here too. To let guests add photos, turn on <b>Collaborate</b> for the album in Google Photos, then choose <b>My Google Photos album</b> under Guest photo upload below so the QR code on the screen opens it. This reads the album\'s public web page, not Google\'s official API, so it could stop working if Google changes that page. When that happens nothing is deleted and this card says so.')
      + '</div><p style="font-size:12px;color:var(--muted);margin:0 0 10px">Keep a Google Photos album and the slideshow in step, with nothing to tap after setup.</p>' + gabody + '</div>';
  }

  // Immich card (feedback #70) — an Immich server's album copied in by itself (src/immich.js). Address + API key once, then pick the album.
  let imCard = '';
  let imAlbums = null;
  if (im && !im.error && im.connected && (!im.album_id || photosImChoosing)) { try { const r = await apiFetch('/api/immich/albums'); imAlbums = r && r.albums ? r.albums : []; if (r && r.error) imAlbums = null; } catch (e) { imAlbums = null; } }
  if (im && !im.error) {
    const ix = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const accBtn = 'background:var(--accent);color:#fff;border-color:var(--accent)';
    let imbody;
    if (!im.connected) {
      imbody = '<input class="form-input" id="im-url" placeholder="http://192.168.1.20:2283" value="' + ix(im.url) + '" style="margin:0 0 8px" autocomplete="off">'
        + '<input class="form-input" id="im-key" type="password" placeholder="API key" style="margin:0 0 8px" autocomplete="off">'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="im-connect" style="' + accBtn + '">Connect</button></div>'
        + '<div id="im-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>';
    } else if (!im.album_id || photosImChoosing) {
      imbody = '<div style="font-size:12px;color:var(--muted);margin-bottom:8px">Connected. Pick the album to show.</div>'
        + (imAlbums && imAlbums.length
          ? '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select class="form-input" id="im-album" style="width:auto;margin:0;max-width:100%">' + imAlbums.map((a) => '<option value="' + ix(a.id) + '"' + (a.id === im.album_id ? ' selected' : '') + '>' + ix(a.name) + ' (' + a.count + ')</option>').join('') + '</select><button class="btn-mini" id="im-pick" style="' + accBtn + '">Use this album</button>' + (im.album_id ? '<button class="btn-mini" id="im-pick-cancel">Cancel</button>' : '') + '</div>'
          : '<div style="font-size:12px;color:#c0392b">' + (imAlbums ? 'This Immich has no albums yet. Make one in Immich, then come back.' : "Couldn't read the albums. Check that the key has the album.read permission.") + '</div>')
        + '<div style="margin-top:10px"><button class="btn-mini" id="im-off" style="color:#c0392b">Disconnect</button></div>'
        + '<div id="im-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>';
    } else {
      const last = im.last_sync ? new Date(im.last_sync) : null;
      const lastTxt = last && !isNaN(last) ? last.toLocaleString((window.i18n && i18n.lang) || undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never';
      imbody = '<div style="font-size:12px;color:var(--muted);margin-bottom:8px">' + (im.title ? '<b>' + ix(im.title) + '</b> · ' : '') + im.count + ' photo' + (im.count === 1 ? '' : 's') + ' copied · last checked ' + lastTxt + (im.syncing ? ' · <span style="color:var(--accent)">checking now…</span>' : '') + '</div>'
        + (im.last_error ? '<div style="font-size:12px;color:#c0392b;margin-bottom:8px">' + ix(im.last_error) + '</div>' : '')
        + '<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;margin:8px 0;cursor:pointer"><input type="checkbox" id="im-approve"' + (im.approve ? ' checked' : '') + ' style="margin-top:3px"><span>I look at new photos first (they stay out of the slideshow until I add them)</span></label>'
        + '<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;margin:8px 0;cursor:pointer"><input type="checkbox" id="im-full"' + (im.full ? ' checked' : '') + ' style="margin-top:3px"><span>Use the full-size pictures (sharper on a big screen, uses more space; the key also needs the asset.download permission)</span></label>'
        + '<div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin:10px 0"><div style="font-weight:600;font-size:13px;margin-bottom:6px">' + phqIco('play') + ' Show this album on a screen</div>'
        + (gaScreens.length
          ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><select class="form-input" id="im-screen" style="width:auto;margin:0">' + gaScreens.map((x) => '<option value="' + ix(x.device_id) + '">' + ix(x.name) + '</option>').join('') + '</select>'
            + '<select class="form-input" id="im-secs" style="width:auto;margin:0" title="Seconds each photo stays up">' + [5, 10, 15, 30, 60].map((n) => '<option value="' + n + '"' + (Number(im.seconds) === n ? ' selected' : '') + '>' + n + ' sec per photo</option>').join('') + '</select>'
            + '<button class="btn-mini" id="im-start" style="' + accBtn + '">' + phqIco('play') + ' Start</button><button class="btn-mini" id="im-stop">■ Stop</button></div>'
            + '<div style="font-size:12px;color:var(--muted);margin-top:6px">It also appears under Presentations as a playlist.</div>'
          : '<div style="font-size:12px;color:var(--muted)">No screen is online right now. When one is, you can start the album on it here.</div>')
        + '</div>'
        + (im.waiting ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0"><span style="font-size:13px;font-weight:600">' + im.waiting + ' photo' + (im.waiting === 1 ? '' : 's') + ' waiting for you</span><button class="btn-mini" id="im-approve-all" style="' + accBtn + '">Add all to the slideshow</button></div>' : '')
        + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn-mini" id="im-sync">Check now</button><button class="btn-mini" id="im-change">Change album</button><button class="btn-mini" id="im-off" style="color:#c0392b">Disconnect</button></div>'
        + '<div id="im-status" style="font-size:12px;color:var(--muted);margin-top:8px"></div>';
    }
    imCard = '<div id="im-card">'
      + '<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:4px">How it works '
      + infoBtn('In Immich open <b>Account Settings → API Keys → New API Key</b>, give it the permissions <b>album.read</b>, <b>asset.read</b> and <b>asset.view</b> (nothing that can change anything; add <b>asset.download</b> only if you want the full-size pictures), and paste the key here together with the address you use to open Immich, for example <b>http://192.168.1.20:2283</b>. Then pick an album. Photos added to the album are copied into this library by themselves, about every 10 minutes, and a photo taken out of the album is removed here too. The screen that runs Piazza HQ must be able to reach your Immich server.')
      + '</div><p style="font-size:12px;color:var(--muted);margin:0 0 4px">Show an album from your own Immich server, with nothing to tap after setup.</p><p style="font-size:12px;color:var(--muted);margin:0 0 10px">Tested with Immich 1.144.1, 2.7.5, 3.4.3 and 4.0.0. Other versions are not checked.</p>' + imbody + '</div>';
  }

  // Guest photo upload card — a QR code on the screen during a presentation; guests add photos from their own phone (src/guest-upload.js). Off until turned on.
  let guest = null;
  try { guest = await apiFetch('/api/guest-upload'); } catch (e) { guest = null; }
  let guestCard = '';
  if (guest && !guest.host_only) {
    const gesc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const cbRow = (id, on, text) => '<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;margin:8px 0;cursor:pointer"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + ' style="margin-top:3px"><span>' + text + '</span></label>';
    const untilTxt = guest.until ? new Date(guest.until).toLocaleString((window.i18n && i18n.lang) || undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    let gbody = cbRow('gu-on', guest.enabled, 'Let guests add photos');
    if (guest.enabled) {
      const state = !guest.open ? '<span style="color:#c0392b">Closed: the time you set ran out. Pick how long to keep it open to open it again.</span>'
        : (guest.until ? 'Open until ' + gesc(untilTxt) + '.' : 'Open until you turn it off.');
      const hrsOpt = (v, label) => '<option value="' + v + '">' + label + '</option>';
      gbody += '<div style="font-size:12px;color:var(--muted);margin:2px 0 10px">' + state + '</div>'
        + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px"><label for="gu-hours" style="font-size:13px">Keep it open for</label>'
        + '<select class="form-input" id="gu-hours" style="width:auto;margin:0">' + hrsOpt(2, '2 hours') + hrsOpt(8, '8 hours') + hrsOpt(24, '1 day') + hrsOpt(72, '3 days') + hrsOpt(0, 'Until I turn it off') + '</select>'
        + '<button class="btn-mini" id="gu-hours-go">Start from now</button></div>'
        + cbRow('gu-qr', guest.qr, 'Show the QR code on the screen while a presentation is running')
        + (guest.qr ? (function () {
          const lk = Object.assign({ style: 'card', size: 100, corner: 'bl', opacity: 100, bg: '#ffffff', fg: '#000000', text: '#141824', title: '' }, guest.look || {});
          const copt = (v, label) => '<option value="' + v + '"' + (lk.corner === v ? ' selected' : '') + '>' + label + '</option>';
          const chip = (v, label) => '<button type="button" class="btn-mini gu-style" data-style="' + v + '" style="' + (lk.style === v ? 'background:var(--accent);color:#fff;border-color:var(--accent)' : '') + '">' + label + '</button>';
          const PRESETS = [['Classic', '#ffffff', '#000000', '#141824'], ['Cream', '#f6efe0', '#2b2118', '#2b2118'], ['Ocean', '#e6f1ff', '#0b2a4a', '#0b2a4a'], ['Forest', '#e8f3e8', '#123d1f', '#123d1f'], ['Rose', '#fde8ee', '#5a1030', '#5a1030'], ['Night', '#141824', '#ffffff', '#ffffff']];
          const sw = PRESETS.map((p) => '<button type="button" class="gu-preset" data-bg="' + p[1] + '" data-fg="' + p[2] + '" data-text="' + p[3] + '" title="' + p[0] + '" aria-label="' + p[0] + '" style="width:28px;height:28px;border-radius:50%;border:2px solid var(--border);padding:0;cursor:pointer;background:linear-gradient(135deg,' + p[1] + ' 50%,' + p[2] + ' 50%)"></button>').join('');
          const col = (id, label, v) => '<label for="' + id + '" style="font-size:13px">' + label + '</label><input type="color" id="' + id + '" value="' + gesc(v) + '" style="width:44px;height:30px;padding:0;border:1px solid var(--border);border-radius:6px;background:none;cursor:pointer">';
          return '<div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin:6px 0 10px"><div style="font-weight:600;font-size:13px;margin-bottom:8px">How the QR code looks on the screen</div>'
            + '<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start"><div id="gu-look-prev" style="position:relative;width:132px;height:75px;background:#2a2f3a;border-radius:6px;flex:none;overflow:hidden"><div id="gu-look-card" style="position:absolute;border-radius:3px;display:flex;align-items:center;justify-content:center"></div></div>'
            + '<div style="flex:1;min-width:210px"><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">' + chip('card', 'Card') + chip('basic', 'Code only') + chip('poster', 'Poster') + '</div>'
            + '<div style="display:grid;grid-template-columns:auto 1fr auto;gap:8px 10px;align-items:center;font-size:13px">'
            + '<label for="gu-size">Size</label><input type="range" id="gu-size" min="50" max="250" step="10" value="' + lk.size + '"><span id="gu-size-v" style="min-width:3.2em;text-align:right">' + lk.size + '%</span>'
            + '<label for="gu-opacity">Opacity</label><input type="range" id="gu-opacity" min="40" max="100" step="5" value="' + lk.opacity + '"><span id="gu-opacity-v" style="min-width:3.2em;text-align:right">' + lk.opacity + '%</span>'
            + '<label for="gu-corner">Placement</label><select class="form-input" id="gu-corner" style="margin:0;grid-column:2 / span 2">' + copt('bl', 'Bottom left') + copt('br', 'Bottom right') + copt('tl', 'Top left') + copt('tr', 'Top right') + '</select>'
            + '</div></div></div>'
            + '<div style="margin-top:12px;font-weight:600;font-size:13px">Colors</div>'
            + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0">' + sw + '</div>'
            + '<div style="display:flex;gap:10px 14px;flex-wrap:wrap;align-items:center">' + col('gu-bg', 'Panel', lk.bg) + col('gu-fg', 'Code', lk.fg) + col('gu-text', 'Text', lk.text) + '</div>'
            + '<div id="gu-contrast" style="font-size:12px;margin-top:6px;min-height:16px"></div>'
            + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px"><label for="gu-title" style="font-size:13px">Heading</label><input class="form-input" id="gu-title" maxlength="40" placeholder="Add your photos" value="' + gesc(lk.title) + '" style="margin:0;flex:1;min-width:160px"></div>'
            + '<div style="font-size:12px;color:var(--muted);margin-top:6px">A very faint or very small code is hard for a phone to read. Check it from where your guests will stand.</div></div>';
        })() : '')
        + (guest.target === 'album' ? '' : cbRow('gu-approve', guest.approve, 'I look at new photos first (they stay out of the slideshow until I add them)'));   // with the album QR, new photos come through the album card's own switch
      if (guest.album_available) {
        gbody += '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 4px"><label for="gu-target" style="font-size:13px">The QR code opens</label>'
          + '<select class="form-input" id="gu-target" style="width:auto;margin:0"><option value="pi">A page on this device</option><option value="album">My Google Photos album</option></select></div>'
          + (guest.target === 'album' ? '<div style="font-size:12px;color:var(--muted);margin:0 0 6px">Guests join the album in Google Photos and add photos there; they show up here within about 10 minutes. Turn on <b>Collaborate</b> for the album in Google Photos so they can add.</div>' : '');
      }
      if (guest.url) {
        gbody += '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:10px 0"><div id="gu-qrbox" style="width:110px;height:110px;background:#fff;padding:5px;border-radius:8px;flex:none"></div>'
          + '<div style="flex:1;min-width:180px"><input class="form-input" id="gu-url" readonly value="' + gesc(guest.url) + '" style="margin:0 0 8px;font-size:12px">'
          + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="gu-copy">Copy link</button>' + (guest.target === 'album' ? '' : '<button class="btn-mini" id="gu-new" style="color:#c0392b">Make a new link</button>') + '</div></div></div>';
      } else {
        gbody += '<p style="font-size:12px;color:#c0392b;margin:8px 0">This screen could not find its home-network address, so there is no link to show. Set one under Settings.</p>';
      }
      if (guest.waiting) {
        gbody += '<div style="border-top:1px solid var(--border);margin-top:12px;padding-top:12px"><div style="font-weight:600;font-size:13px;margin-bottom:8px">' + guest.waiting + ' photo' + (guest.waiting === 1 ? '' : 's') + ' waiting for you</div>'
          + '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">' + (guest.waiting_photos || []).map((p) => '<img src="' + gesc(p.url) + '" alt="" loading="lazy" style="width:64px;height:64px;object-fit:cover;border-radius:8px;border:1px solid var(--border)">').join('') + '</div>'
          + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-mini" id="gu-approve-all" style="background:var(--accent);color:#fff;border-color:var(--accent)">Add all to the slideshow</button><button class="btn-mini" id="gu-discard-all" style="color:#c0392b">Remove them all</button></div></div>';
      } else if (guest.total) {
        gbody += '<div style="font-size:12px;color:var(--muted);margin-top:8px">' + guest.total + ' guest photo' + (guest.total === 1 ? '' : 's') + ' so far. Nothing is waiting.</div>';
      }
    }
    guestCard = '<div id="guest-card">'
      + '<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:4px">How it works '
      + infoBtn('Show a QR code on the screen while a presentation runs. Guests scan it with their phone camera and add photos, with no app and no sign-in. It only works on your home Wi-Fi (a guest Wi-Fi that is kept separate cannot reach it), it only adds photos, and the link stops working when you make a new one or the time you set runs out. Photos wait for your OK unless you turn that off, and they are tagged <b>guest</b>.')
      + '</div><p style="font-size:12px;color:var(--muted);margin:0 0 6px">Let people at a party, class or meeting add photos from their own phone.</p>' + gbody + '</div>';
  }

  let photoGrid = '';
  if (photos.length === 0) {
    photoGrid = `<div class="empty-state"><div class="emoji">${phqIco('photo')}</div><p>No photos yet.</p></div>`;
  } else {
    const activeCount = photos.filter(p => p.active === undefined || p.active === 1).length;
    photoGrid = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <div class="ph-hint" id="photos-grid-hint">${activeCount} of ${photos.length} in slideshow · tap a photo to include/exclude</div>
        <div style="display:flex;gap:8px">
          <button class="btn-mini" id="photos-select-all">All</button>
          <button class="btn-mini" id="photos-select-none">None</button>
          <button class="btn-mini" id="photos-tag-mode-btn">${phqIco('tag')} Tag multiple</button>
        </div>
      </div>
      <div id="photos-tag-bar" style="display:none">
        <span style="font-size:12px;color:var(--muted)"><span id="photos-tag-selcount">0</span> selected</span>
        <input class="form-input" id="photos-tag-bulk-input" placeholder="Tag to apply, e.g. kids" style="flex:1;min-width:140px;margin:0">
        <button class="btn-mini" id="photos-tag-apply-btn" style="background:var(--accent);color:#fff;border-color:var(--accent)">Apply</button>
        <button class="btn-mini" id="photos-tag-cancel-btn">Cancel</button>
      </div>
      <div class="photo-grid" id="photos-grid">` + photos.map(p => {
        const isActive = p.active === undefined || p.active === 1;
        return `
        <div class="photo-thumb${isActive ? '' : ' photo-inactive'}" data-id="${p.id}" data-active="${isActive ? '1' : '0'}" role="button" title="Tap to ${isActive ? 'exclude from' : 'include in'} slideshow">
          <img src="/uploads/${p.filename}" alt="${p.label || ''}">
          ${p.label ? `<div class="photo-thumb-label">${p.label}</div>` : ''}
          <div class="photo-thumb-check">${isActive ? '✓' : ''}</div>
          <div class="photo-thumb-selectbox"></div>
          <button class="photo-thumb-del" data-id="${p.id}">✕</button>
          <button class="photo-thumb-tag" data-id="${p.id}" data-tags="${(p.tags||'').replace(/"/g,'&quot;')}" title="Edit tags" onclick="event.stopPropagation()">${phqIco('tag')}${p.tags ? ' ' + p.tags.split(',')[0] : ''}</button>
        </div>`;
      }).join('') + `</div>`;
  }

  const pn = (n) => n + ' photo' + (n === 1 ? '' : 's');
  const phSection = (id, icon, label, sub, inner) => accordionSection({ id, icon, label, sub: String(sub).replace(/&/g, '&amp;').replace(/</g, '&lt;'), inner }, photosOpenSection === id);
  const expPill = ' <span style="font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border:1px solid var(--border);border-radius:99px;padding:1px 7px;color:var(--muted);vertical-align:middle">Experimental</span>';
  const warn = (e) => e ? '! ' : '';
  const secs = [];
  secs.push(phSection('ph-mine', phqIco('photo'), 'Your photos', pn(photos.length), `
    <input type="file" id="photo-file-input" accept="image/jpeg,image/png,image/webp,image/gif" multiple>
    <div class="ph-add"><button type="button" class="btn btn-primary" id="upload-zone">+ Add photos</button>
      ${infoBtn('Tap a photo to take it out of the slideshow, or to put it back. Use the tag button to give it a tag (e.g. "kids", "vacation"): in <b>Screens</b>, a screen\'s screensaver can then show just that tag. To choose <b>which</b> photos show in a placed widget, add a Photo widget to a <b>layout</b> instead.')}</div>
    ${photoGrid}`));
  if (albumCard) secs.push(phSection('ph-icloud', phqIco('cloud'), 'iCloud Shared Album', warn(album.last_error) + (album.connected ? pn(album.count) + ' imported' : 'Not connected'), albumCard));
  if (gpCard) secs.push(phSection('ph-gp', phqIco('photo'), 'Google Photos', !gp.configured ? 'Needs Google setup first' : (gp.connected ? pn(gp.count) + ' imported' : 'Not connected'), gpCard));
  if (gaCard) secs.push(phSection('ph-ga', phqIco('photo'), 'Google Photos shared album' + expPill, warn(ga.last_error) + (ga.connected ? (ga.title ? ga.title + ' · ' : '') + pn(ga.count) : 'Not connected'), gaCard));
  if (imCard) secs.push(phSection('ph-im', phqIco('folder'), 'Immich', warn(im.last_error) + (!im.connected ? 'Not connected' : (im.album_id ? (im.title ? im.title + ' · ' : '') + pn(im.count) : 'Pick an album')), imCard));
  if (guestCard) secs.push(phSection('ph-guest', phqIco('phone'), 'Guest photo upload', !guest.enabled ? 'Off' : (!guest.open ? 'Closed' : (guest.waiting ? 'On · ' + pn(guest.waiting) + ' waiting' : 'On')), guestCard));

  $('content').innerHTML = `
    ${typeof photosSubtabBar === 'function' ? photosSubtabBar('photos') : ''}
    <div class="accordion ph-page" id="photos-accordion">${secs.join('')}</div>
  `;
  wireAccordion('photos-accordion');
  document.querySelectorAll('#photos-accordion > .acc-section > .acc-head').forEach((h) => h.addEventListener('click', () => {      // remember which section is open (this runs after the accordion's own handler)
    const sec = h.parentElement;
    photosOpenSection = sec.classList.contains('open') ? sec.dataset.acc : '';
  }));

  if (typeof wirePhotosSubtabBar === 'function') wirePhotosSubtabBar();
  // Upload
  $('upload-zone').addEventListener('click', () => $('photo-file-input').click());
  $('photo-file-input').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    $('upload-zone').disabled = true;
    $('upload-zone').textContent = 'Uploading…';
    let failed = '', done = 0;
    // A plain fetch() here never sent the session token, so this silently
    // 401'd ("Upload failed: Unauthorized") on any device with a PIN set —
    // same bug class as the reminder-icon/custom-theme uploads below.
    // apiFetch() already handles a FormData body correctly (it just skips
    // setting Content-Type, same as the working chore-photo upload).
    for (const file of files) {
      const fd = new FormData();
      fd.append('photo', file);
      fd.append('label', file.name.replace(/\.[^.]+$/, ''));
      const data = await apiFetch('/api/photos', { method: 'POST', body: fd });
      if (!data || data.error || data.__networkError) failed = (data && data.error) || 'connection lost'; else done++;
    }
    if (failed) showToast('Upload failed: ' + failed);
    else showToast(done === 1 ? 'Photo uploaded ✓' : `${done} photos uploaded ✓`);
    renderPhotos();
  });

  // iCloud shared-album card
  if ($('album-save-btn')) {
    $('album-save-btn').addEventListener('click', async () => {
      const url = ($('album-url').value || '').trim();
      if (!url) { showToast('Paste a shared-album link first'); return; }
      const btn = $('album-save-btn'); btn.disabled = true; btn.textContent = 'Saving…';
      const r = await apiFetch('/api/photo-album', { method: 'PUT', body: JSON.stringify({ url }) });
      if (r && r.error) { showToast('❌ ' + r.error); btn.disabled = false; btn.textContent = 'Connect'; return; }
      showToast('Album connected — importing photos…');
      setTimeout(renderPhotos, 2500);
    });
  }
  if ($('album-sync-btn')) {
    $('album-sync-btn').addEventListener('click', async () => {
      const btn = $('album-sync-btn'); btn.disabled = true; btn.textContent = 'Syncing…';
      const r = await apiFetch('/api/photo-album/sync', { method: 'POST' });
      if (r && r.error) showToast('❌ ' + r.error);
      else showToast(`Sync done: +${r.added || 0} −${r.removed || 0}${r.skipped ? ` (${r.skipped} skipped)` : ''}`);
      renderPhotos();
    });
  }
  if ($('album-disconnect-btn')) {
    $('album-disconnect-btn').addEventListener('click', async () => {
      if (!await appConfirm('Disconnect the iCloud album? Photos it imported will be removed from this library (your uploads stay).')) return;
      const r = await apiFetch('/api/photo-album', { method: 'DELETE' });
      showToast(r && r.removed != null ? `Removed ${r.removed} imported photo${r.removed === 1 ? '' : 's'}` : 'Album disconnected');
      renderPhotos();
    });
  }

  // Google Photos shared-album card
  if ($('ga-card')) {
    const gaStatus = (h) => { if ($('ga-status')) $('ga-status').innerHTML = h; };
    const gaErr = (t) => '<span style="color:#c0392b">' + String(t || '').replace(/</g, '&lt;') + '</span>';
    if ($('ga-save')) $('ga-save').addEventListener('click', async () => {
      const url = $('ga-url').value.trim();
      if (!url) { gaStatus(gaErr('Paste the album link from Google Photos.')); return; }
      $('ga-save').disabled = true; gaStatus('Connecting…');
      const r = await apiFetch('/api/google-album', { method: 'PUT', body: JSON.stringify({ url }) });
      if (r && r.error) { gaStatus(gaErr(r.error)); $('ga-save').disabled = false; return; }
      showToast('Album connected ✓ copying the photos now');
      // the first copy starts at once: look again every few seconds until it has finished (or gone wrong), then show the result
      let tries = 0;
      const tick = async () => {
        if (!$('ga-card') || tries++ > 25) return;
        let s = null; try { s = await apiFetch('/api/google-album'); } catch (e) { s = null; }
        if (s && !s.syncing && (s.last_sync || s.last_error)) { renderPhotos(); return; }
        setTimeout(tick, 2500);
      };
      setTimeout(tick, 2000);
    });
    if ($('ga-sync')) $('ga-sync').addEventListener('click', async () => {
      $('ga-sync').disabled = true; gaStatus('Checking the album…');
      const r = await apiFetch('/api/google-album/sync', { method: 'POST', body: '{}' });
      if (r && r.error) showToast(r.error); else showToast(r && (r.added || r.removed) ? 'Album checked: ' + (r.added || 0) + ' added, ' + (r.removed || 0) + ' removed' : 'Album checked: nothing new');
      renderPhotos();
    });
    if ($('ga-start')) {
      $('ga-secs').addEventListener('change', () => apiFetch('/api/google-album', { method: 'PUT', body: JSON.stringify({ seconds: Number($('ga-secs').value) }) }));
      $('ga-start').addEventListener('click', async () => {
        const id = $('ga-screen').value, name = $('ga-screen').selectedOptions[0] ? $('ga-screen').selectedOptions[0].textContent : 'the screen';
        $('ga-start').disabled = true; gaStatus('Starting…');
        const secs = await apiFetch('/api/google-album', { method: 'PUT', body: JSON.stringify({ seconds: Number($('ga-secs').value) }) }).catch((e) => ({ error: e && e.message }));
        const pl = secs && secs.error ? secs : await apiFetch('/api/google-album/playlist', { method: 'POST', body: '{}' }).catch((e) => ({ error: e && e.message }));
        if (!pl || pl.error) { gaStatus(gaErr((pl && pl.error) || 'Could not start.')); $('ga-start').disabled = false; return; }
        const r = await apiFetch('/api/screens/' + encodeURIComponent(id) + '/presentation', { method: 'POST', body: JSON.stringify({ action: 'start', kind: 'playlist', id: pl.playlist_id, mode: 'auto' }) }).catch((e) => ({ error: e && e.message }));
        $('ga-start').disabled = false;
        if (!r || r.error) { gaStatus(gaErr((r && r.error) || 'Could not start.')); return; }
        gaStatus(`Showing the album on ${String(name).replace(/</g, '&lt;')} ✓`);
        showToast(`Album started on ${name} ✓`);
      });
      $('ga-stop').addEventListener('click', async () => {
        const id = $('ga-screen').value;
        const r = await apiFetch('/api/screens/' + encodeURIComponent(id) + '/presentation', { method: 'POST', body: JSON.stringify({ action: 'stop' }) }).catch((e) => ({ error: e && e.message }));
        if (r && r.error) gaStatus(gaErr(r.error)); else { gaStatus('Stopped ✓'); showToast('Presentation stopped'); }
      });
    }
    if ($('ga-approve')) $('ga-approve').addEventListener('change', async () => { await apiFetch('/api/google-album', { method: 'PUT', body: JSON.stringify({ approve: $('ga-approve').checked }) }); renderPhotos(); });
    if ($('ga-approve-all')) $('ga-approve-all').addEventListener('click', async () => {
      const r = await apiFetch('/api/google-album/approve', { method: 'POST', body: '{}' });
      showToast(r && r.approved ? 'Added ' + r.approved + ' photo' + (r.approved === 1 ? '' : 's') + ' to the slideshow ✓' : 'Nothing to add'); renderPhotos();
    });
    if ($('ga-off')) $('ga-off').addEventListener('click', async () => {
      if (!await appConfirm('Disconnect this album? The photos copied from it are removed from this library. Your own uploads and the album in Google Photos are not touched.')) return;
      const r = await apiFetch('/api/google-album', { method: 'DELETE' });
      showToast(r && r.removed != null ? 'Album disconnected. Removed ' + r.removed + ' copied photo' + (r.removed === 1 ? '' : 's') : 'Album disconnected'); renderPhotos();
    });
  }

  // Immich card
  if ($('im-card')) {
    const imStatus = (h) => { if ($('im-status')) $('im-status').innerHTML = h; };
    const imErr = (m) => '<span style="color:#c0392b">' + String(m || '').replace(/</g, '&lt;') + '</span>';
    if ($('im-connect')) $('im-connect').addEventListener('click', async () => {
      const url = $('im-url').value.trim(), key = $('im-key').value.trim();
      if (!url || !key) { imStatus(imErr('Type the address of your Immich server and paste an API key.')); return; }
      $('im-connect').disabled = true; imStatus('Connecting…');
      const r = await apiFetch('/api/immich', { method: 'PUT', body: JSON.stringify({ url, key }) });
      if (r && r.error) { imStatus(imErr(r.error)); $('im-connect').disabled = false; return; }
      showToast('Immich connected ✓ now pick an album');
      renderPhotos();
    });
    if ($('im-pick')) $('im-pick').addEventListener('click', async () => {
      $('im-pick').disabled = true; imStatus('Copying the photos…');
      const r = await apiFetch('/api/immich', { method: 'PUT', body: JSON.stringify({ album_id: $('im-album').value }) });
      if (r && r.error) { imStatus(imErr(r.error)); $('im-pick').disabled = false; return; }
      photosImChoosing = false;
      showToast('Album connected ✓ copying the photos now');
      let tries = 0;
      const tick = async () => {
        if (!$('im-card') || tries++ > 25) return;
        let s = null; try { s = await apiFetch('/api/immich'); } catch (e) { s = null; }
        if (s && !s.syncing && (s.last_sync || s.last_error)) { renderPhotos(); return; }
        setTimeout(tick, 2500);
      };
      renderPhotos(); setTimeout(tick, 2500);
    });
    if ($('im-pick-cancel')) $('im-pick-cancel').addEventListener('click', () => { photosImChoosing = false; renderPhotos(); });
    if ($('im-change')) $('im-change').addEventListener('click', () => { photosImChoosing = true; renderPhotos(); });
    if ($('im-sync')) $('im-sync').addEventListener('click', async () => {
      $('im-sync').disabled = true; imStatus('Checking the album…');
      const r = await apiFetch('/api/immich/sync', { method: 'POST', body: '{}' });
      if (r && r.error) showToast(r.error); else showToast(r && (r.added || r.removed) ? 'Album checked: ' + (r.added || 0) + ' added, ' + (r.removed || 0) + ' removed' : 'Album checked: nothing new');
      renderPhotos();
    });
    if ($('im-start')) {
      $('im-secs').addEventListener('change', () => apiFetch('/api/immich', { method: 'PUT', body: JSON.stringify({ seconds: Number($('im-secs').value) }) }));
      $('im-start').addEventListener('click', async () => {
        const id = $('im-screen').value, name = $('im-screen').selectedOptions[0] ? $('im-screen').selectedOptions[0].textContent : 'the screen';
        $('im-start').disabled = true; imStatus('Starting…');
        const secs = await apiFetch('/api/immich', { method: 'PUT', body: JSON.stringify({ seconds: Number($('im-secs').value) }) }).catch((e) => ({ error: e && e.message }));
        const pl = secs && secs.error ? secs : await apiFetch('/api/immich/playlist', { method: 'POST', body: '{}' }).catch((e) => ({ error: e && e.message }));
        if (!pl || pl.error) { imStatus(imErr((pl && pl.error) || 'Could not start.')); $('im-start').disabled = false; return; }
        const r = await apiFetch('/api/screens/' + encodeURIComponent(id) + '/presentation', { method: 'POST', body: JSON.stringify({ action: 'start', kind: 'playlist', id: pl.playlist_id, mode: 'auto' }) }).catch((e) => ({ error: e && e.message }));
        $('im-start').disabled = false;
        if (!r || r.error) { imStatus(imErr((r && r.error) || 'Could not start.')); return; }
        imStatus(`Showing the album on ${String(name).replace(/</g, '&lt;')} ✓`);
        showToast(`Album started on ${name} ✓`);
      });
      $('im-stop').addEventListener('click', async () => {
        const id = $('im-screen').value;
        const r = await apiFetch('/api/screens/' + encodeURIComponent(id) + '/presentation', { method: 'POST', body: JSON.stringify({ action: 'stop' }) }).catch((e) => ({ error: e && e.message }));
        if (r && r.error) imStatus(imErr(r.error)); else { imStatus('Stopped ✓'); showToast('Presentation stopped'); }
      });
    }
    if ($('im-approve')) $('im-approve').addEventListener('change', async () => { await apiFetch('/api/immich', { method: 'PUT', body: JSON.stringify({ approve: $('im-approve').checked }) }); renderPhotos(); });
    if ($('im-full')) $('im-full').addEventListener('change', async () => { await apiFetch('/api/immich', { method: 'PUT', body: JSON.stringify({ full: $('im-full').checked }) }); showToast($('im-full').checked ? 'Full-size pictures from the next check' : 'Screen-size pictures from the next check'); });
    if ($('im-approve-all')) $('im-approve-all').addEventListener('click', async () => {
      const r = await apiFetch('/api/immich/approve', { method: 'POST', body: '{}' });
      showToast(r && r.approved ? 'Added ' + r.approved + ' photo' + (r.approved === 1 ? '' : 's') + ' to the slideshow ✓' : 'Nothing to add'); renderPhotos();
    });
    if ($('im-off')) $('im-off').addEventListener('click', async () => {
      if (!await appConfirm('Disconnect Immich? The photos copied from it are removed from this library. Your own uploads and your Immich server are not touched.')) return;
      const r = await apiFetch('/api/immich', { method: 'DELETE' });
      photosImChoosing = false;
      showToast(r && r.removed != null ? 'Immich disconnected. Removed ' + r.removed + ' copied photo' + (r.removed === 1 ? '' : 's') : 'Immich disconnected'); renderPhotos();
    });
  }

  // Guest photo upload card
  if ($('guest-card')) {
    const guPut = async (body, msg) => {
      const r = await apiFetch('/api/guest-upload', { method: 'PUT', body: JSON.stringify(body) });
      if (r && r.error) { showToast(r.error); } else if (msg) showToast(msg);
      renderPhotos();
    };
    $('gu-on').addEventListener('change', () => guPut($('gu-on').checked ? { enabled: true, hours: $('gu-hours') ? Number($('gu-hours').value) : 24 } : { enabled: false }, $('gu-on').checked ? 'Guests can add photos now ✓' : 'Guest upload is off'));
    if ($('gu-hours')) {
      $('gu-hours').value = '24';
      $('gu-hours-go').addEventListener('click', () => guPut({ enabled: true, hours: Number($('gu-hours').value) }, 'Guest upload is open ✓'));
    }
    if ($('gu-qr')) $('gu-qr').addEventListener('change', () => guPut({ qr: $('gu-qr').checked }));
    if ($('gu-size')) {
      // the little screen shows what you are choosing while you drag; the choice is saved when you let go
      const lk = Object.assign({ style: 'card', corner: 'bl', bg: '#ffffff', fg: '#000000', text: '#141824' }, guest.look || {});
      const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const ratio = (a2, b2) => { const x = lum(a2), y = lum(b2); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const drawLook = () => {
        const card = $('gu-look-card'); if (!card) return;
        const sz = Number($('gu-size').value) / 100, c = $('gu-corner').value, pad = 5, bg = $('gu-bg').value, fg = $('gu-fg').value, tx = $('gu-text').value;
        const tile = (n) => '<div style="width:' + Math.round(n * sz) + 'px;height:' + Math.round(n * sz) + 'px;flex:none;background:repeating-conic-gradient(' + fg + ' 0 25%,' + bg + ' 0 50%) 0 0/' + Math.max(2, Math.round(n * sz / 6)) + 'px ' + Math.max(2, Math.round(n * sz / 6)) + 'px"></div>';
        const bar = (w2) => '<div style="width:' + Math.round(w2 * sz) + 'px;height:' + Math.max(2, Math.round(3 * sz)) + 'px;border-radius:2px;background:' + tx + ';opacity:.8"></div>';
        card.style.background = bg; card.style.padding = Math.max(2, Math.round(3 * sz)) + 'px'; card.style.gap = Math.max(1, Math.round(2 * sz)) + 'px';
        if (lk.style === 'poster') { card.style.flexDirection = 'column'; card.innerHTML = bar(18) + tile(18) + bar(11); }
        else if (lk.style === 'basic') { card.style.flexDirection = 'row'; card.innerHTML = tile(17); }
        else { card.style.flexDirection = 'row'; card.innerHTML = tile(15) + '<div style="display:flex;flex-direction:column;gap:' + Math.max(1, Math.round(2 * sz)) + 'px">' + bar(15) + bar(10) + '</div>'; }
        card.style.opacity = String(Number($('gu-opacity').value) / 100);
        card.style.left = /l$/.test(c) ? pad + 'px' : 'auto'; card.style.right = /r$/.test(c) ? pad + 'px' : 'auto';
        card.style.top = /^t/.test(c) ? pad + 'px' : 'auto'; card.style.bottom = /^b/.test(c) ? pad + 'px' : 'auto';
        $('gu-size-v').textContent = $('gu-size').value + '%'; $('gu-opacity-v').textContent = $('gu-opacity').value + '%';
        const r = ratio(bg, fg), note = $('gu-contrast');
        if (note) {
          if (r < 4) { note.style.color = '#c0392b'; note.textContent = 'These two colors are too close: a phone could not read the code.'; }
          else if (lum(fg) > lum(bg)) { note.style.color = 'var(--muted)'; note.textContent = 'A light code on a dark panel: most phones read it, a few older ones do not.'; }
          else { note.style.color = 'var(--muted)'; note.textContent = ''; }
        }
        document.querySelectorAll('.gu-style').forEach((b2) => { const on = b2.dataset.style === lk.style; b2.style.background = on ? 'var(--accent)' : ''; b2.style.color = on ? '#fff' : ''; b2.style.borderColor = on ? 'var(--accent)' : ''; });
      };
      drawLook();
      const save = (body) => apiFetch('/api/guest-upload', { method: 'PUT', body: JSON.stringify(body) }).then((r) => { if (r && r.error) { showToast(r.error); renderPhotos(); } else showToast('Saved ✓ (the screen picks it up within 30 seconds)'); });
      $('gu-size').addEventListener('input', drawLook); $('gu-opacity').addEventListener('input', drawLook);
      $('gu-corner').addEventListener('change', drawLook);
      ['gu-bg', 'gu-fg', 'gu-text'].forEach((id) => $(id).addEventListener('input', drawLook));
      $('gu-size').addEventListener('change', () => save({ size: Number($('gu-size').value) }));
      $('gu-opacity').addEventListener('change', () => save({ opacity: Number($('gu-opacity').value) }));
      $('gu-corner').addEventListener('change', () => save({ corner: $('gu-corner').value }));
      document.querySelectorAll('.gu-style').forEach((b2) => b2.addEventListener('click', () => { lk.style = b2.dataset.style; drawLook(); save({ style: lk.style }); }));
      ['gu-bg', 'gu-fg', 'gu-text'].forEach((id) => $(id).addEventListener('change', () => save({ bg: $('gu-bg').value, fg: $('gu-fg').value, text: $('gu-text').value })));
      document.querySelectorAll('.gu-preset').forEach((b2) => b2.addEventListener('click', () => { $('gu-bg').value = b2.dataset.bg; $('gu-fg').value = b2.dataset.fg; $('gu-text').value = b2.dataset.text; drawLook(); save({ bg: b2.dataset.bg, fg: b2.dataset.fg, text: b2.dataset.text }); }));
      $('gu-title').addEventListener('change', () => save({ title: $('gu-title').value }));
    }
    if ($('gu-approve')) $('gu-approve').addEventListener('change', () => guPut({ approve: $('gu-approve').checked }));
    if ($('gu-target')) { $('gu-target').value = guest.target === 'album' ? 'album' : 'pi'; $('gu-target').addEventListener('change', () => guPut({ target: $('gu-target').value })); }
    if ($('gu-copy')) $('gu-copy').addEventListener('click', () => copyToClipboard($('gu-url').value));
    if ($('gu-qrbox') && guest && guest.url) {
      (function draw() { if (!$('gu-qrbox')) return; if (typeof QRCode === 'undefined') { setTimeout(draw, 200); return; } $('gu-qrbox').innerHTML = ''; try { new QRCode($('gu-qrbox'), { text: guest.url, width: 100, height: 100, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); } catch (e) { /* no QR */ } })();
    }
    if ($('gu-new')) $('gu-new').addEventListener('click', async () => {
      if (!await appConfirm('Make a new link? The QR code now on the screen and any copy of the old link stop working at once.')) return;
      await apiFetch('/api/guest-upload/new-link', { method: 'POST', body: '{}' });
      showToast('New link made ✓'); renderPhotos();
    });
    if ($('gu-approve-all')) $('gu-approve-all').addEventListener('click', async () => {
      const r = await apiFetch('/api/guest-upload/approve', { method: 'POST', body: JSON.stringify({ all: true }) });
      showToast(r && r.approved ? 'Added ' + r.approved + ' photo' + (r.approved === 1 ? '' : 's') + ' to the slideshow ✓' : 'Nothing to add'); renderPhotos();
    });
    if ($('gu-discard-all')) $('gu-discard-all').addEventListener('click', async () => {
      if (!await appConfirm('Remove all the photos waiting for your OK? They are deleted and cannot be brought back.')) return;
      const r = await apiFetch('/api/guest-upload/discard', { method: 'POST', body: JSON.stringify({ all: true }) });
      showToast(r && r.discarded ? 'Removed ' + r.discarded + ' photo' + (r.discarded === 1 ? '' : 's') : 'Nothing to remove'); renderPhotos();
    });
  }

  // Google Photos card
  const gpStatus = (h) => { if ($('gp-status')) $('gp-status').innerHTML = h; };
  const gpPollPick = async (deadline) => {
    if (!$('gp-status')) return; // left this tab
    if (Date.now() > deadline) { gpStatus('The picker timed out — tap Pick photos to try again.'); return; }
    let r;
    try { r = await apiFetch('/api/google-photos/pick-poll', { method: 'POST', body: '{}' }); } catch (e) { r = { status: 'pending' }; }
    if (r.status === 'done') { showToast(r.added ? 'Added ' + r.added + ' photo' + (r.added === 1 ? '' : 's') + ' from Google Photos ✓' : 'No new photos picked'); renderPhotos(); return; }
    if (r.status === 'expired' || r.status === 'none') { gpStatus('The picker closed without any photos.'); return; }
    if (r.status === 'error') { gpStatus('<span style="color:#c0392b">' + String(r.error || 'Something went wrong').replace(/</g, '&lt;') + '</span>'); return; }
    gpStatus(r.status === 'importing' ? 'Copying your photos in…' : 'Waiting for you to finish picking in Google Photos…');
    setTimeout(() => gpPollPick(deadline), 4000);
  };
  const gpWaiting = (uri, expires, opened) => {
    gpStatus('<a href="' + String(uri).replace(/"/g, '&quot;') + '" target="_blank" rel="noopener" style="color:var(--accent)">Open the Google Photos picker</a>, choose your photos and tap Done.<div style="margin-top:6px">Waiting for you to finish…</div>');
    gpPollPick(expires || Date.now() + 30 * 60 * 1000);
  };
  if ($('gp-connect-btn')) {
    $('gp-connect-btn').addEventListener('click', async () => {
      const btn = $('gp-connect-btn'); btn.disabled = true; gpStatus('Preparing…');
      let start; try { start = await apiFetch('/api/google-photos/connect-start', { method: 'POST', body: '{}' }); } catch (e) { start = null; }
      if (!start || !start.auth_url) { gpStatus((start && start.error) || 'Could not start the connection.'); btn.disabled = false; return; }
      try { window.open(start.auth_url, '_blank', 'noopener'); } catch (e) {}
      gpStatus('<a href="' + start.auth_url.replace(/"/g, '&quot;') + '" target="_blank" rel="noopener" style="color:var(--accent)">Open the Google sign-in page</a>, pick the account that has your photos, and approve.<div style="margin-top:6px">Waiting for you to approve…</div>');
      const deadline = Date.now() + 15 * 60 * 1000;
      const poll = async () => {
        if (!$('gp-status')) return;
        if (Date.now() > deadline) { gpStatus('Timed out — tap Connect to try again.'); btn.disabled = false; return; }
        let r; try { r = await apiFetch('/api/google-photos/connect-poll', { method: 'POST', body: JSON.stringify({ state: start.state }) }); } catch (e) { r = { status: 'pending' }; }
        if (r.status === 'pending') { setTimeout(poll, 3000); return; }
        if (r.status === 'connected') { showToast('✓ Google Photos connected'); renderPhotos(); return; }
        gpStatus(r.status === 'denied' ? 'Access was not granted in the Google prompt.' : 'Something went wrong: ' + String(r.error || r.status).replace(/</g, '&lt;'));
        btn.disabled = false;
      };
      setTimeout(poll, 3000);
    });
  }
  if ($('gp-pick-btn')) {
    $('gp-pick-btn').addEventListener('click', async () => {
      const btn = $('gp-pick-btn'); btn.disabled = true; gpStatus('Opening the picker…');
      const r = await apiFetch('/api/google-photos/pick', { method: 'POST', body: '{}' });
      btn.disabled = false;
      if (!r || r.error) { gpStatus('<span style="color:#c0392b">' + String((r && r.error) || 'Could not open the picker').replace(/</g, '&lt;') + '</span>'); return; }
      try { window.open(r.picker_uri, '_blank', 'noopener'); } catch (e) {}
      gpWaiting(r.picker_uri, r.expires);
    });
    // Came back to this tab while a picker was still open: carry on waiting for it.
    if (gp && gp.session) gpWaiting(gp.session.picker_uri, gp.session.expires);
  }
  if ($('gp-disconnect-btn')) {
    $('gp-disconnect-btn').addEventListener('click', async () => {
      if (!await appConfirm('Disconnect Google Photos? Photos already imported stay in your library.')) return;
      await apiFetch('/api/google-photos/disconnect', { method: 'POST', body: '{}' });
      showToast('Google Photos disconnected'); renderPhotos();
    });
  }
  if ($('gp-remove-btn')) {
    $('gp-remove-btn').addEventListener('click', async () => {
      if (!await appConfirm('Remove the photos imported from Google Photos and disconnect? Your uploads stay.')) return;
      const r = await apiFetch('/api/google-photos', { method: 'DELETE' });
      showToast(r && r.removed != null ? 'Removed ' + r.removed + ' imported photo' + (r.removed === 1 ? '' : 's') : 'Disconnected');
      renderPhotos();
    });
  }

  // Delete photo
  document.querySelectorAll('.photo-thumb-del').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation(); // don't also trigger the thumb's include/exclude toggle
      await deleteWithUndo(`/api/photos/${btn.dataset.id}`, 'Photo removed', renderPhotos, '#photo-file-input');
    });
  });

  // Tag a photo (comma-separated). Tags let a screen's screensaver show just a subset
  // — e.g. tag some photos "kids" and point one screen's screensaver at that tag.
  document.querySelectorAll('.photo-thumb-tag').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const current = btn.dataset.tags || '';
      const next = await appPrompt('Tags for this photo (comma-separated, e.g. "family, kids"):', current);
      if (next === null) return;
      await apiFetch(`/api/photos/${btn.dataset.id}`, { method: 'PUT', body: JSON.stringify({ tags: next }) });
      showToast('Tags saved ✓');
      renderPhotos();
    });
  });

  // Tag-selection mode state. When on, tapping a thumbnail selects it for bulk tagging
  // instead of toggling slideshow inclusion; the mode is local UI state, not persisted.
  let tagModeOn = false;
  const tagSelected = new Set();

  function updateTagBar() {
    const bar = $('photos-tag-bar');
    const count = $('photos-tag-selcount');
    if (count) count.textContent = String(tagSelected.size);
    if (bar) bar.style.display = tagModeOn ? 'flex' : 'none';
  }

  if ($('photos-tag-mode-btn')) {
    $('photos-tag-mode-btn').addEventListener('click', () => {
      tagModeOn = !tagModeOn;
      tagSelected.clear();
      const grid = $('photos-grid'), hint = $('photos-grid-hint'), btn = $('photos-tag-mode-btn');
      if (grid) grid.classList.toggle('tag-mode', tagModeOn);
      document.querySelectorAll('.photo-thumb').forEach(t => t.classList.remove('tag-selected'));
      if (hint) hint.textContent = tagModeOn
        ? 'Tap photos to select them, then apply a tag to all at once.'
        : `${document.querySelectorAll('.photo-thumb:not(.photo-inactive)').length} of ${document.querySelectorAll('.photo-thumb').length} in slideshow · tap a photo to include/exclude`;
      if (btn) btn.textContent = tagModeOn ? '✕ Cancel' : 'Tag multiple';
      updateTagBar();
    });
  }
  if ($('photos-tag-cancel-btn')) {
    $('photos-tag-cancel-btn').addEventListener('click', () => $('photos-tag-mode-btn').click());
  }
  if ($('photos-tag-apply-btn')) {
    $('photos-tag-apply-btn').addEventListener('click', async () => {
      const tag = ($('photos-tag-bulk-input').value || '').trim();
      if (!tag) { showToast('Enter a tag first'); return; }
      if (!tagSelected.size) { showToast('Select at least one photo'); return; }
      const btn = $('photos-tag-apply-btn');
      btn.disabled = true; btn.textContent = 'Applying…';
      // Merge the new tag into each selected photo's existing tags (don't clobber ones already set).
      for (const id of tagSelected) {
        const thumbTag = document.querySelector(`.photo-thumb-tag[data-id="${id}"]`);
        const existing = (thumbTag && thumbTag.dataset.tags || '').split(',').map(t => t.trim()).filter(Boolean);
        if (!existing.includes(tag)) existing.push(tag);
        await apiFetch(`/api/photos/${id}`, { method: 'PUT', body: JSON.stringify({ tags: existing.join(',') }) });
      }
      showToast(`Tagged ${tagSelected.size} photo${tagSelected.size===1?'':'s'} "${tag}" ✓`);
      tagModeOn = false; tagSelected.clear();
      renderPhotos();
    });
  }

  // Tap a thumbnail: in tag mode, toggle selection; otherwise include/exclude from the slideshow.
  document.querySelectorAll('.photo-thumb').forEach(thumb => {
    thumb.addEventListener('click', async () => {
      const id = thumb.dataset.id;
      if (tagModeOn) {
        if (tagSelected.has(id)) { tagSelected.delete(id); thumb.classList.remove('tag-selected'); }
        else { tagSelected.add(id); thumb.classList.add('tag-selected'); }
        const box = thumb.querySelector('.photo-thumb-selectbox');
        if (box) box.innerHTML = tagSelected.has(id) ? phqIco('check') : '';
        updateTagBar();
        return;
      }
      const nowActive = thumb.dataset.active !== '1'; // toggling
      // Optimistic UI: flip immediately, then persist
      thumb.dataset.active = nowActive ? '1' : '0';
      thumb.classList.toggle('photo-inactive', !nowActive);
      const check = thumb.querySelector('.photo-thumb-check');
      if (check) check.textContent = nowActive ? '✓' : '';
      const r = await apiFetch(`/api/photos/${id}`, {
        method: 'PUT', body: JSON.stringify({ active: nowActive }),
      });
      if (r && r.error) { showToast('❌ ' + r.error); renderPhotos(); return; }
      renderPhotos(); // refresh the "N of M" count
    });
  });

  // Select all / none for the slideshow
  if ($('photos-select-all')) {
    $('photos-select-all').addEventListener('click', async () => {
      const all = await apiFetch('/api/photos');
      const ids = Array.isArray(all) ? all.map(p => p.id) : [];
      await apiFetch('/api/photos-active', { method: 'PUT', body: JSON.stringify({ activeIds: ids }) });
      showToast('All photos in slideshow ✓');
      renderPhotos();
    });
  }
  if ($('photos-select-none')) {
    $('photos-select-none').addEventListener('click', async () => {
      await apiFetch('/api/photos-active', { method: 'PUT', body: JSON.stringify({ activeIds: [] }) });
      showToast('All photos excluded');
      renderPhotos();
    });
  }
}

// ── Displays ──────────────────────────────────────────────────────────────────
// Shared by the Devices tab (screensaver tag/photo dropdowns) and the Layout
// tab's photo widget (its own, independent tag dropdown) — populates
// window._photoTags and window._photosList once, whichever tab triggers it first.
async function ensurePhotoTagsLoaded() {
  if (window._photoTags !== undefined) return; // already loaded (even an empty array counts)
  try {
    const photos = await apiFetch('/api/photos');
    window._photosList = photos || [];
    const tagSet = new Set();
    (photos || []).forEach(p => (p.tags || '').split(',').forEach(t => { const v = t.trim(); if (v) tagSet.add(v); }));
    window._photoTags = Array.from(tagSet).sort();
  } catch { window._photoTags = []; window._photosList = []; }
}

async function renderDisplaysTab() {
  // Just the physical screens now — profile/template/saved-layout management
  // moved to the Layout tab's own sub-tabs (Profiles/Templates/Saved Layouts),
  // since those aren't really "devices" at all, just the tooling for what a
  // device can show. This tab is now purely about the hardware: which screens
  // exist and which profile each one is currently showing.
  $('content').innerHTML = `
    <div class="subtab-bar" id="screens-tabs">
      <button type="button" class="subtab-btn" data-screens-sub="screens">Screens</button>
      <button type="button" class="subtab-btn" data-screens-sub="layouts">Layouts</button>
    </div>
    <div id="screens-layouts"></div>
    <div id="screens-devices" style="margin-bottom:6px">
      <p style="font-size:12px;color:var(--muted);margin:0 0 12px;padding:0 2px">Your screens, and the layout each one shows. Pick another layout and the screen switches right away.</p>
      <div id="screen-health"></div>
      <div id="screens-list"><div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div></div>
      <div id="add-display-section" style="margin-top:20px"></div>
    </div>`;
  loadScreens();
  wireScreensTabs();           // 26-navigation.js
  renderScreensLayouts();
  if (typeof loadScreenHealth === 'function') loadScreenHealth();
  startScreensAutoRefresh();
  renderAddDisplaySection();
}

// ── Add a Display (non-Pi) ───────────────────────────────────────────────────
// This is really the same mechanism the Layout tab's Profiles list already
// exposes (every profile has always had a shareable URL) — surfaced here
// instead, since "how do I add another screen" is what someone actually
// comes to the Devices tab looking for, not the Layout tab. A screen is
// just anything with a browser pointed at this URL: an old tablet, a Fire
// Stick's browser, a spare monitor plugged into a cheap streaming box —
// none of that requires a Raspberry Pi at all.
// What is being added: a screen that shows one of the layouts ('screen'), or a touch tile display for a tablet or a phone ('tablet', the /tablet and /phone pages: see 15-tablet-editor.js).
let addDisplayMode = 'screen', addTabletId = '', addTabletPath = '/tablet';
async function renderAddDisplaySection() {
  const section = $('add-display-section');
  if (!section) return;
  let displays = [], tablets = [], ts = { installed: false, ip: null, port: null };
  try {
    [displays, tablets, ts] = await Promise.all([
      getDisplaysList(),
      apiFetch('/api/tablets').catch(() => []),
      apiFetch('/api/tailscale-status').catch(() => ({ installed: false, ip: null, port: null })),
    ]);
  } catch {}
  displays = Array.isArray(displays) ? displays : [];
  tablets = Array.isArray(tablets) ? tablets : [];
  if (!displays.length && !tablets.length) { section.innerHTML = ''; return; }
  if (!displays.length) addDisplayMode = 'tablet';                                           // only touch tile displays can be added without a layout

  const defaultSlug = displays.length ? displays[0].slug : '';
  // Prefer this Pi's own Tailscale IP for the generated URL/QR — it works
  // regardless of what network the NEW device is on, as long as it's also
  // on the same tailnet. window.location.origin only works if the new
  // device happens to share this admin's current network, which isn't a
  // safe assumption for something that might get moved between rooms.
  const baseUrl = ts.installed
    ? `http://${ts.ip}:${ts.port || 3000}`
    : window.location.origin;
  const chip = (mode, label) => `<button type="button" class="btn add-display-mode" data-mode="${mode}" style="width:auto;margin:0;padding:6px 14px;font-size:13px;${addDisplayMode === mode ? '' : 'background:var(--card);border:1px solid var(--border)'}">${label}</button>`;
  const notice = ts.installed ? `
          <div style="background:rgba(52,211,153,0.12);border:1px solid rgba(52,211,153,0.35);border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:12px;color:#34d399">
            ✓ Tailscale detected on this server — the link/QR below will work from any device on your tailnet, not just this Wi-Fi network.
          </div>
        ` : `
          <div style="background:rgba(255,176,32,0.1);border:1px solid rgba(255,176,32,0.35);border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:12px;color:#ffb020">
            ${phqIco('warn')} Tailscale isn't detected on this server. The link below will only work if
            the new device is on this <b>same Wi-Fi network</b>. For a device that might
            move between rooms or networks (a tablet you carry around, a Fire Stick),
            install Tailscale on <b>both</b> this server and the new device first —
            <a href="https://tailscale.com/download" target="_blank" rel="noopener" style="color:#ffb020">tailscale.com/download</a>.
          </div>
        `;
  const head = `
      <div style="padding:14px 16px 4px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
          <span style="font-size:18px">${phqIco('screen')}</span>
          <b style="font-size:14px">Add a Display</b>
        </div>
        ${displays.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 12px" role="group" aria-label="What are you adding?">${chip('screen', 'A screen')}${chip('tablet', 'A tablet or phone')}</div>` : ''}`;

  if (addDisplayMode === 'tablet') {
    // A tablet or phone: pick one that exists (or make a new one), then its address and QR code. The tiles are edited in Layout, Tablet.
    if (!tablets.some((t) => t.id === addTabletId) && addTabletId !== 'new') addTabletId = tablets.length ? tablets[0].id : 'new';
    const isNew = addTabletId === 'new';
    const url = isNew ? '' : `${baseUrl}${addTabletPath}?t=${encodeURIComponent(addTabletId)}`;
    const pathChip = (path, label) => `<button type="button" class="btn add-tablet-path" data-path="${path}" style="width:auto;margin:0;padding:4px 10px;font-size:12px;${addTabletPath === path ? '' : 'background:var(--card);border:1px solid var(--border)'}">${label}</button>`;
    section.innerHTML = `
    <div class="settings-card" style="margin-top:4px">${head}
        <p style="font-size:12px;color:var(--muted);margin:0 0 14px">A touch dashboard for a wall tablet or a phone, with your lights, locks, scenes, remotes and family lists. Open its address on the device, then add it to the home screen.</p>
        ${notice}
      </div>
      <div class="settings-row" style="margin-bottom:12px">
        <label>Which tablet or phone?</label>
        <select class="form-input" id="add-tablet-pick">
          ${tablets.map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === addTabletId ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}
          <option value="new" ${isNew ? 'selected' : ''}>＋ A new tablet or phone…</option>
        </select>
      </div>
      ${isNew ? `
      <div style="padding:0 16px 14px;display:flex;flex-direction:column;gap:8px">
        <input class="form-input" id="add-tablet-name" maxlength="40" placeholder="Name, for example Kitchen tablet or Dad's phone" aria-label="Name of the tablet or phone">
        ${tablets.length ? `<label style="font-size:12px;color:var(--muted)">Start with the tiles of <select class="form-input" id="add-tablet-copy" style="margin-top:4px"><option value="">No tiles (start empty)</option>${tablets.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('')}</select></label>` : ''}
        <button type="button" class="btn btn-primary" id="add-tablet-create" style="width:auto;margin:0;align-self:flex-start">Add it</button>
      </div>` : `
      <div style="padding:0 16px 14px;display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
        <div id="add-display-qr" style="background:#fff;padding:10px;border-radius:10px;flex-shrink:0"></div>
        <div style="flex:1;min-width:180px">
          <div style="display:flex;gap:6px;margin:0 0 8px" role="group" aria-label="Which device">${pathChip('/tablet', 'For a tablet')}${pathChip('/phone', 'For a phone')}</div>
          <p style="font-size:11px;color:var(--muted);margin:0 0 6px">Scan on the device, or open this address in its browser:</p>
          <div style="display:flex;gap:8px;align-items:center">
            <code id="add-display-url" style="font-size:11px;word-break:break-all;background:var(--bg,#0f1420);border-radius:6px;padding:8px 10px;flex:1">${escapeHtml(url)}</code>
            <button id="add-display-copy-btn" style="background:var(--card);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px 10px;font-size:13px;cursor:pointer;flex-shrink:0">${phqIco('copy')}</button>
          </div>
          <button type="button" id="add-display-tablet-link" style="background:none;border:none;color:var(--accent);font-size:12px;font-weight:600;cursor:pointer;padding:8px 0 0">Choose its tiles ›</button>
        </div>
      </div>`}
    </div>`;
    section.querySelectorAll('.add-display-mode').forEach((b) => b.addEventListener('click', () => { addDisplayMode = b.dataset.mode; renderAddDisplaySection(); }));
    $('add-tablet-pick').addEventListener('change', (e) => { addTabletId = e.target.value; renderAddDisplaySection(); });
    if (isNew) {
      $('add-tablet-create').addEventListener('click', async () => {
        const name = ($('add-tablet-name').value || '').trim();
        if (!name) { showToast('Give it a name first.'); return; }
        const copy = $('add-tablet-copy') ? $('add-tablet-copy').value : '';
        const r = await apiFetch('/api/tablets', { method: 'POST', body: JSON.stringify(copy ? { name, copy_from: copy } : { name }) });
        if (r && r.id) { addTabletId = r.id; renderAddDisplaySection(); } else showToast('❌ ' + ((r && r.error) || 'Could not add'));
      });
    } else {
      const qrEl = $('add-display-qr');
      try { new QRCode(qrEl, { text: url, width: 130, height: 130, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); } catch {}
      section.querySelectorAll('.add-tablet-path').forEach((b) => b.addEventListener('click', () => { addTabletPath = b.dataset.path; renderAddDisplaySection(); }));
      $('add-display-copy-btn').addEventListener('click', () => copyToClipboard($('add-display-url').textContent));
      $('add-display-tablet-link').addEventListener('click', () => { try { localStorage.setItem('phq_edit_tablet', addTabletId); } catch { /* ignore */ } if (typeof TE !== 'undefined') TE.id = addTabletId; layoutSubTab = 'tablet'; const b = document.querySelector('.tab[data-tab="layout"]'); if (b) b.click(); });
    }
    return;
  }

  section.innerHTML = `
    <div class="settings-card" style="margin-top:4px">${head}
        <p style="font-size:12px;color:var(--muted);margin:0 0 14px">Any screen with a web browser can show your layout — an old tablet, a Fire Stick or Chromecast's browser, a spare monitor on a cheap streaming box. No Pi, no install script needed.</p>
        ${notice}
      </div>
      <div class="settings-row" style="margin-bottom:12px">
        <label>Which layout should it show?</label>
        <select class="form-input" id="add-display-profile-select">
          ${displays.map(d => `<option value="${d.slug}">${escapeHtml(d.name)}</option>`).join('')}
        </select>
      </div>
      <div style="padding:0 16px 14px;display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
        <div id="add-display-qr" style="background:#fff;padding:10px;border-radius:10px;flex-shrink:0"></div>
        <div style="flex:1;min-width:180px">
          <p style="font-size:11px;color:var(--muted);margin:0 0 6px">Scan on the new device, or open this address in its browser:</p>
          <div style="display:flex;gap:8px;align-items:center">
            <code id="add-display-url" style="font-size:11px;word-break:break-all;background:var(--bg,#0f1420);border-radius:6px;padding:8px 10px;flex:1">${baseUrl}/?display=${defaultSlug}</code>
            <button id="add-display-copy-btn" style="background:var(--card);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px 10px;font-size:13px;cursor:pointer;flex-shrink:0">${phqIco('copy')}</button>
          </div>
        </div>
      </div>
    </div>`;

  const renderQr = (slug) => {
    const url = `${baseUrl}/?display=${slug}`;
    $('add-display-url').textContent = url;
    const qrEl = $('add-display-qr');
    qrEl.innerHTML = '';
    try { new QRCode(qrEl, { text: url, width: 130, height: 130, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); } catch {}
  };
  renderQr(defaultSlug);
  section.querySelectorAll('.add-display-mode').forEach((b) => b.addEventListener('click', () => { addDisplayMode = b.dataset.mode; renderAddDisplaySection(); }));
  $('add-display-profile-select').addEventListener('change', (e) => renderQr(e.target.value));
  $('add-display-copy-btn').addEventListener('click', () => copyToClipboard($('add-display-url').textContent));
}

// Builds just the toggle link + empty-state + profile cards fragment — kept
// separate from the intro paragraph and "Add a profile" card below (which
// never change based on the filter) so the "Show all" toggle can replace
// ONLY this fragment in place, not the entire sub-tab. That's what actually
// fixes the "collapses and reshows" effect: swapping the whole panel's
// innerHTML (intro text, add-profile input and any half-typed name in it,
// scroll position) for a change that's really just "reveal a few more
// cards" was the disruption, not the filtering itself.
function buildProfilesListHtml(displays, visibleDisplays, inactiveCount) {
  let html = '';
  if (inactiveCount > 0) {
    html += `
      <div style="text-align:center;padding:2px 0 10px">
        <button id="profiles-toggle-all-btn" style="background:none;border:none;color:var(--accent);font-size:12.5px;font-weight:600;cursor:pointer;padding:6px 10px">
          ${showAllProfiles ? 'Show only active' : `Show all (${inactiveCount} not on an active device)`}
        </button>
      </div>`;
  }
  if (!visibleDisplays.length) {
    html += `<div class="empty-state"><div class="emoji">${phqIco('sliders')}</div><p>No layouts are showing on a screen right now.</p></div>`;
  }
  visibleDisplays.forEach(d => {
    const url = `${window.location.origin}/?display=${encodeURIComponent(d.slug)}`;
    const forceO = d.force_orientation || 'auto';
    const rot = Number(d.rotation) || 0;
    const themeBadge = d.theme
      ? `<span style="display:inline-block;font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;background:var(--accent2);color:#fff;border-radius:6px;padding:2px 7px;margin-left:8px;vertical-align:middle">${phqIco('palette')} ${d.theme}</span>`
      : '';
    html += `
      <div class="swipe-wrap" data-id="${d.id}" data-name="${escapeHtml(d.name)}" data-slug="${d.slug}" data-can-delete="${displays.length > 1 ? 1 : 0}">
        <div class="swipe-bg">
          <span class="swipe-bg-dup">⧉ Duplicate</span>
          <span class="swipe-bg-del">Delete</span>
        </div>
        <div class="event-card swipe-card" style="flex-direction:column;align-items:stretch;gap:8px">
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1;min-width:0">
            <div class="event-card-title">${escapeHtml(d.name)}${themeBadge}</div>
            <div class="event-card-sub" style="word-break:break-all">${url}</div>
          </div>
          <div class="event-card-actions" style="flex-shrink:0">
            <button class="icon-btn display-copy-btn" data-url="${url}" title="Copy URL">${phqIco('copy')}</button>
            <button class="icon-btn display-editlayout-btn" data-slug="${d.slug}" data-name="${escapeHtml(d.name)}" title="Edit this layout">${phqIco('sliders')}</button>
            <button class="icon-btn display-rename-btn" data-id="${d.id}" data-name="${escapeHtml(d.name)}" title="Rename">${phqIco('pencil')}</button>
            ${displays.length > 1 ? `<button class="icon-btn del display-del-btn" data-id="${d.id}" data-name="${escapeHtml(d.name)}" title="Remove">${phqIco('trash')}</button>` : ''}
          </div>
        </div>
        <!-- Deliberately NOT appending ?preview=1 here — that flag disables
             direct-editing (tap-to-edit on the display itself), so this
             needs to be the actual, real display URL a screen would load,
             not the Layout tab's own testing-only Live Edit panel link above. Confirmed
             the hard way: someone reaching their real screen through a
             preview-flavored link (this one, prior to being re-enabled, or
             the Layout tab's own "Open in New Tab" button, which correctly
             stays preview-flavored on purpose) had no way to tell that was
             why direct-editing wasn't showing up. -->
        <a href="${url}" target="_blank" rel="noopener" style="display:inline-block;font-size:12px;color:var(--accent2);text-decoration:none">${phqIco('open')} Open this display in a new tab</a>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-self:flex-start">
          <button class="display-theme-btn" data-id="${d.id}" style="background:none;border:1px solid var(--border);color:var(--text);border-radius:8px;padding:4px 10px;font-size:11px;cursor:pointer">Change theme</button>
          ${d.theme ? `<button class="display-cleartheme-btn" data-id="${d.id}" style="background:none;border:1px solid var(--border);color:var(--muted);border-radius:8px;padding:4px 10px;font-size:11px;cursor:pointer">Remove theme</button>` : ''}
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px">
          <div style="flex:1;min-width:130px">
            <label style="font-size:11px;color:var(--muted);display:block;margin-bottom:4px">Force Orientation</label>
            <select class="form-input display-orientation-select" data-id="${d.id}">
              <option value="auto"      ${forceO==='auto'?'selected':''}>Use Screen Settings</option>
              <option value="landscape" ${forceO==='landscape'?'selected':''}>Landscape</option>
              <option value="portrait"  ${forceO==='portrait'?'selected':''}>Portrait</option>
            </select>
          </div>
          <div style="flex:1;min-width:130px">
            <label style="font-size:11px;color:var(--muted);display:block;margin-bottom:4px">Rotate View</label>
            <select class="form-input display-rotation-select" data-id="${d.id}">
              <option value="0"   ${rot===0?'selected':''}>Use Screen Settings</option>
              <option value="90"  ${rot===90?'selected':''}>90° clockwise</option>
              <option value="180" ${rot===180?'selected':''}>180°</option>
              <option value="270" ${rot===270?'selected':''}>270° clockwise</option>
            </select>
          </div>
          <div style="flex:1;min-width:130px">
            <label style="font-size:11px;color:var(--muted);display:block;margin-bottom:4px">Font</label>
            <select class="form-input display-font-select" data-id="${d.id}">
              <option value="">${d.theme === 'chalkboard' || d.theme === 'chalk' ? "Theme default (Caveat)" : "Default (Inter / DM Sans)"}</option>
              ${Object.keys(FONT_CHOICES).map(f => `<option value="${f}" ${d.fontFamily === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
          </div>
        </div>
        <p style="font-size:11px;color:var(--muted);margin:2px 0 0">"Rotate View" turns the whole display in the browser — use it to get landscape/portrait right without changing the Pi's OS screen rotation. "Font" applies to every widget on this layout, unless a specific widget has chosen its own.</p>
        </div>
      </div>`;
  });
  return html;
}

// Wires everything inside the profile-list fragment above (toggle button,
// swipe gestures, every per-card action). Callable standalone after either
// a full render OR an in-place toggle update — each call only finds/binds
// elements currently in the DOM, so re-running it after replacing the list
// fragment is safe (old elements are gone, not double-bound) and necessary
// (new elements start with no listeners at all).
function wireProfilesList(displays) {
  wireProfileSwipes();
  if ($('profiles-toggle-all-btn')) {
    $('profiles-toggle-all-btn').addEventListener('click', () => {
      // In-place only — deliberately NOT calling renderLayoutProfilesSubTab()
      // here, which would replace the whole sub-tab (intro text, the
      // add-profile input and anything half-typed in it, scroll position)
      // just to reveal a few more cards. That full replace was the
      // "collapses and reshows" effect. This recomputes the filtered set
      // from the same `displays`/activeSlugs this render already has
      // (closed over below), rebuilds ONLY the list container's HTML, and
      // rewires just that fragment.
      showAllProfiles = !showAllProfiles;
      refreshProfilesList(displays);
    });
  }
  document.querySelectorAll('.display-copy-btn').forEach(btn => {
    btn.addEventListener('click', () => copyToClipboard(btn.dataset.url));
  });

  document.querySelectorAll('.display-editlayout-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      // Remember which profile to open, then jump to the Editor sub-tab —
      // same idea as before (this used to jump to a separate Layout tab),
      // just staying within Layout's own sub-tabs now.
      currentDisplaySlug = btn.dataset.slug;
      try { localStorage.setItem('lastEditedDisplay', btn.dataset.slug); } catch {}
      layoutSubTab = 'editor';
      renderLayoutTab();
    });
  });

  document.querySelectorAll('.display-rename-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const others = [...document.querySelectorAll('.display-rename-btn')].filter(b => b !== btn).map(b => b.dataset.name);
      const newName = await askUniqueName('Rename layout:', btn.dataset.name, others, 'layout');
      if (!newName || newName === btn.dataset.name) return;
      const r = await apiFetch(`/api/displays/${btn.dataset.id}`, {
        method: 'PUT', body: JSON.stringify({ name: newName }),
      });
      if (r && r.error) { await appAlert(r.error); return; }
      showToast('Layout renamed ✓');
      renderLayoutProfilesSubTab();
    });
  });

  document.querySelectorAll('.display-orientation-select').forEach(sel => {
    sel.addEventListener('change', async () => {
      const r = await apiFetch(`/api/displays/${sel.dataset.id}`, {
        method: 'PUT', body: JSON.stringify({ force_orientation: sel.value }),
      });
      cachedDisplays = null; // invalidate so other views reflect the change
      if (r.error) showToast('❌ ' + r.error);
    });
  });

  document.querySelectorAll('.display-rotation-select').forEach(sel => {
    sel.addEventListener('change', async () => {
      const r = await apiFetch(`/api/displays/${sel.dataset.id}`, {
        method: 'PUT', body: JSON.stringify({ rotation: parseInt(sel.value) }),
      });
      cachedDisplays = null; // invalidate so other views reflect the change
      if (r.error) showToast('❌ ' + r.error);
    });
  });

  document.querySelectorAll('.display-font-select').forEach(sel => {
    sel.addEventListener('change', async () => {
      const r = await apiFetch(`/api/displays/${sel.dataset.id}`, {
        method: 'PUT', body: JSON.stringify({ fontFamily: sel.value }),
      });
      cachedDisplays = null; // invalidate so other views reflect the change
      if (r.error) showToast('❌ ' + r.error);
    });
  });

  document.querySelectorAll('.display-del-btn').forEach(btn => {
    btn.addEventListener('click', () => deleteDisplayById(btn.dataset.id, btn.dataset.name));
  });

  document.querySelectorAll('.display-theme-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const list = await getDisplaysList();
      const d = list.find(x => String(x.id) === String(btn.dataset.id));
      if (d) openThemePicker(d, () => renderLayoutProfilesSubTab());
    });
  });

  document.querySelectorAll('.display-cleartheme-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await apiFetch(`/api/displays/${btn.dataset.id}`, {
        method: 'PUT', body: JSON.stringify({ theme: '' }),
      });
      cachedDisplays = null;
      showToast('Theme removed');
      renderLayoutProfilesSubTab();
    });
  });
}

// The actual in-place update the toggle button triggers: recompute the
// visible set from the already-fetched `displays` (no re-fetch needed —
// active/inactive status doesn't change just because the filter did),
// swap only #profiles-list-wrap's contents, and rewire that fragment.
function refreshProfilesList(displays) {
  const activeSlugsSync = _lastProfilesActiveSlugs || new Set();
  const activeDisplays = displays.filter(d => activeSlugsSync.has(d.slug));
  const inactiveCount = displays.length - activeDisplays.length;
  const visibleDisplays = showAllProfiles ? displays : activeDisplays;
  const wrap = $('profiles-list-wrap');
  if (!wrap) return;
  wrap.innerHTML = buildProfilesListHtml(displays, visibleDisplays, inactiveCount);
  wireProfilesList(displays);
}
let _lastProfilesActiveSlugs = null; // set by renderLayoutProfilesSubTab, read by refreshProfilesList above

async function renderLayoutProfilesSubTab() {
  const displays = await getDisplaysList(true); // force refresh — this is the source of truth tab
  const activeSlugs = await getActiveDisplaySlugs(displays);
  _lastProfilesActiveSlugs = activeSlugs;
  const activeDisplays = displays.filter(d => activeSlugs.has(d.slug));
  const inactiveCount = displays.length - activeDisplays.length;
  // Same self-correcting rule as the offline-screens toggle: don't show an
  // empty list with nothing but a "Show all" link and no profiles at all
  // (e.g. no screens registered yet, so nothing counts as active).
  if (!activeDisplays.length && displays.length && !showAllProfiles) {
    showAllProfiles = true;
  }
  const visibleDisplays = showAllProfiles ? displays : activeDisplays;

  $('layout-subtab-content').innerHTML = `
    <p style="font-size:12px;color:var(--muted);margin:0 0 12px;padding:0 2px">A layout is what a screen shows: its widgets, where they sit and its theme. Calendars, photos and other content are shared by all of them. <b>Swipe a layout left to delete, right to duplicate.</b></p>
    <div id="profiles-list-wrap">${buildProfilesListHtml(displays, visibleDisplays, inactiveCount)}</div>
    <div class="settings-card" style="margin-top:12px">
      <div class="settings-row">
        <label>New layout ${infoBtn("A step-by-step guide: pick a name, a theme (or make your own), Cards or Freeform, and the widgets to show. You can change everything afterwards in the Editor.")}</label>
        <button type="button" id="profile-new-btn" style="background:var(--accent);border:none;border-radius:10px;padding:10px 18px;color:#fff;font-size:14px;font-weight:600;cursor:pointer;align-self:flex-start">${phqIco('plus')} New layout…</button>
      </div>
    </div>
  `;

  wireProfilesList(displays);
}

async function renderLayoutSavedSubTab() {
  $('layout-subtab-content').innerHTML = `
    <p style="font-size:12px;color:var(--muted);margin:0 0 12px;padding:0 2px">A template is a copy of a layout to start from. Save one in the Editor (⋯, Save as template), then put it on a screen or make a new layout from it.</p>
    <div id="saved-layout-list"><div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div></div>`;
  loadSavedLayouts();
}

// Small visual swatch representing each theme in the template gallery, so the
// look is previewable without a full screenshot. Mirrors the display's scenes.
const TEMPLATE_SWATCH = {
  july4:    'radial-gradient(circle at 50% 120%, #1b2a6b, #05060f)',
  newyear:  'radial-gradient(circle at 50% 0%, #2a2350, #0a0818)',
  christmas:'radial-gradient(circle at 50% 30%, #14532d, #3b0d12)',
  minimalfam: 'linear-gradient(160deg, #a9b8a0, #7c8a72 65%, #56624f)',
  chalkboard: 'linear-gradient(160deg, #3a3f3a, #22261f)',
  corkboard:  'linear-gradient(160deg, #d9b98a, #c19a6b 60%, #a37b4f)',
  postit:   'linear-gradient(135deg, #cda968, #b88d4e)',
  easter:   'linear-gradient(160deg, #d9f0ff, #ffe5ec 55%, #e8fce9)',
  halloween:'radial-gradient(circle at 50% 120%, #3b1457, #0a0512)',
  autumn:   'radial-gradient(circle at 50% 0%, #7a3b12, #2e1a0d)',
  birthday: 'radial-gradient(circle at 50% 0%, #5a2a6b, #1a1030)',
  valentine:  'radial-gradient(circle at 50% 20%, #ff8fab, #e63950 65%, #8a1024)',
  spring:     'radial-gradient(circle at 50% 20%, #f4a6c0, #52b788 70%)',
  summer:     'linear-gradient(160deg, #ffb703, #0077b6 55%, #023e5c)',
  moderndark: 'radial-gradient(circle at 30% 20%, #22d3ee, #7c5cff 55%, #14101f)',
  homehub:    'radial-gradient(circle at 70% 30%, #7c5cff, #22d3ee 55%, #10141f)',
  minimal:  '#0a0e1a',
  photoframe: 'linear-gradient(160deg, #3a3530, #1a1815 55%, #2b2318)',
  dailydigest:   'linear-gradient(160deg, #e8dcc0, #b8863d 65%, #5c7d5c)',
  commandcenter: 'radial-gradient(circle at 30% 20%, #00d4b8, #0a84ff 55%, #061a2e)',
  aviation: 'linear-gradient(180deg, #0d2240, #3a5f8a 70%, #d98a4a)',
  flightdeck: 'radial-gradient(ellipse at 50% 100%, #5b8dd6, #10151f 65%, #0a0d12)',
  nautical: 'linear-gradient(180deg, #0a2e3d, #1c5a73 55%, #3f8fa8 85%, #e8c468)',
  thanksgiving: 'radial-gradient(circle at 50% 100%, #c2703a, #6b3a17 55%, #2c1608)',
  hanukkah: 'radial-gradient(circle at 50% 70%, #f2c94c, #1d3461 55%, #0a1830)',
  backtoschool: 'linear-gradient(160deg, #d9622b, #2f6b4f 65%, #1c3d2c)',
  custom: 'linear-gradient(160deg, #3a3a3a, #1a1a1a)',
};
// themes with drawn scenery show a small version of the real picture; the colors above stay as they are for the rest
ThemeScenes.IDS.forEach((id) => { TEMPLATE_SWATCH[id] = ThemeScenes.thumbCss(id); });
const TEMPLATE_EMOJI = {};   // the swatch shows the theme's colors; nothing is drawn on it

// ── Change the theme of an existing layout ────────────────────────────────
// A swatch grid in its own overlay (static markup in app.html, wired once below, same pattern as the
// Copy from Another Layout dialog). Tapping a theme applies it right away through
// POST /api/displays/:id/theme, which changes only the look; the widgets stay as they are unless the
// "match the calendar decorations" box is ticked. Used from the Layouts list and from the Editor.
// These template ids are whole-layout presets with no background of their own, so they are not offered.
const THEME_PICKER_SKIP = new Set(['photoframe', 'dailydigest', 'commandcenter', 'backtoschool']);
// 37 themes in one list is a lot to scroll through: three groups, each with its heading
const THEME_GROUPS = [['Simple', ['Basic']], ['Holidays and seasons', ['Holidays', 'Seasons', 'Celebrations']], ['More', []]];
function themeGroupsHtml(list, tile) {
  const all = (Array.isArray(list) ? list : []).filter((t) => !THEME_PICKER_SKIP.has(t.id)), named = new Set(THEME_GROUPS.flatMap((g) => g[1]));
  return THEME_GROUPS.map(([title, cats]) => { const some = all.filter((t) => (cats.length ? cats.includes(t.category) : !named.has(t.category))); return some.length ? `<div style="grid-column:1/-1;font-size:12px;font-weight:600;color:var(--muted);margin-top:4px">${title}</div>` + some.map((t) => tile(t.id, t.name, TEMPLATE_SWATCH[t.id] || '#222', TEMPLATE_EMOJI[t.id] || '')).join('') : ''; }).join('');
}
let _themePickerCtx = null;
async function openThemePicker(display, onDone) {
  _themePickerCtx = { display, onDone };
  $('tp-name').textContent = display.name;
  $('tp-match-cal').checked = false;
  $('tp-moving').checked = !display.fx_off;
  const grid = $('tp-grid');
  grid.innerHTML = `<div style="grid-column:1/-1;color:var(--muted);font-size:13px;padding:8px">Loading…</div>`;
  $('theme-picker-overlay').classList.add('open');
  let list = [], mine = [];
  try { list = await apiFetch('/api/templates'); } catch { list = []; }
  try { mine = await apiFetch('/api/theme-recipes'); } catch { mine = []; }
  if (!list.length) { grid.innerHTML = `<div style="grid-column:1/-1;color:var(--muted);font-size:13px;padding:8px">Couldn't load themes.</div>`; return; }
  const cur = display.theme || '';
  const tile = (id, name, swatch, emoji) => `
    <div class="tp-card" data-theme="${id}" style="border:2px solid ${id === cur ? 'var(--accent)' : 'var(--border)'};border-radius:12px;overflow:hidden;cursor:pointer;background:var(--card)">
      <div style="height:72px;background:${swatch};display:flex;align-items:center;justify-content:center;font-size:22px">${emoji}</div>
      <div style="padding:6px 4px;text-align:center;font-size:11px">${escapeHtml(name)}</div>
    </div>`;
  // themes made by hand, from a photo, by an assistant or from the library come first: they are the ones this household made
  const mineHtml = (Array.isArray(mine) && mine.length)
    ? `<div style="grid-column:1/-1;font-size:12px;font-weight:600;color:var(--muted)">My themes</div>` + mine.map(t => tile('recipe:' + t.id, t.name + (t.status === 'draft' ? ' (new)' : ''), ThemeRecipe.swatchCss(t.recipe), '')).join('') + `<div style="grid-column:1/-1;font-size:12px;font-weight:600;color:var(--muted);margin-top:4px">Ready-made</div>`
    : '';
  grid.innerHTML = mineHtml + tile('', 'No theme', '#0a0e1a', phqIco('ban')) + themeGroupsHtml(list, tile);
}
(function wireThemePicker() {
  const overlay = $('theme-picker-overlay');
  if (!overlay) return;
  const close = () => overlay.classList.remove('open');
  $('tp-close-btn').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  // takes effect at once, whether or not another theme is picked
  $('tp-moving').addEventListener('change', async (e) => {
    if (!_themePickerCtx) return;
    const { display } = _themePickerCtx, on = e.target.checked;
    let r; try { r = await apiFetch(`/api/displays/${display.id}`, { method: 'PUT', body: JSON.stringify({ movingDecorations: on }) }); } catch { r = null; }
    if (!r || r.error) { e.target.checked = !on; showToast('Could not save. Try again.'); return; }
    display.fx_off = on ? 0 : 1; cachedDisplays = null;
    showToast(on ? 'Moving decorations are on' : 'Moving decorations are off');
  });
  $('tp-studio-btn').addEventListener('click', () => {
    if (!_themePickerCtx) return;
    const { display, onDone } = _themePickerCtx;
    openThemeStudio({ display, onDone, refresh: () => openThemePicker(display, onDone) });
  });
  $('tp-grid').addEventListener('click', async (e) => {
    const card = e.target.closest('.tp-card');
    if (!card || !_themePickerCtx) return;
    const { display, onDone } = _themePickerCtx;
    const theme = card.dataset.theme;
    card.style.opacity = '0.5';
    let r;
    try {
      r = await apiFetch(`/api/displays/${display.id}/theme`, {
        method: 'POST', body: JSON.stringify({ theme, matchCalendar: $('tp-match-cal').checked }),
      });
    } catch { r = { error: 'Could not change the theme. Try again.' }; }
    if (r.error) { showToast('❌ ' + r.error); card.style.opacity = '1'; return; }
    close();
    cachedDisplays = null;
    showToast(theme ? 'Theme changed ✓' : 'Theme removed');
    if (onDone) onDone(r);
  });
})();

async function loadSavedLayouts() {
  const list = $('saved-layout-list');
  if (!list) return;
  let presets, displays;
  try {
    [presets, displays] = await Promise.all([
      apiFetch('/api/saved-layouts'),
      getDisplaysList(),
    ]);
  } catch {
    list.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:8px">Couldn't load templates.</div>`;
    return;
  }
  if (!Array.isArray(presets) || !presets.length) {
    list.innerHTML = `<div class="empty-state" style="padding:16px"><div class="emoji">${phqIco('save')}</div><p>No templates yet.<br>Save one in the Editor: ⋯, Save as template.</p></div>`;
    return;
  }

  const displayOptions = (displays || []).map(d =>
    `<option value="${d.slug}">${escapeHtml(d.name)}</option>`
  ).join('');

  list.innerHTML = presets.map(p => {
    const themeBadge = p.theme
      ? `<span style="display:inline-block;font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;background:var(--accent2);color:#fff;border-radius:6px;padding:2px 7px;margin-left:8px;vertical-align:middle">${phqIco('palette')} ${p.theme}</span>`
      : '';
    return `
      <div class="event-card" style="flex-direction:column;align-items:stretch;gap:10px">
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1;min-width:0">
            <div class="event-card-title">${escapeHtml(p.name)}${themeBadge}</div>
          </div>
          <button class="icon-btn del saved-del-btn" data-id="${p.id}" data-name="${(p.name||'').replace(/"/g,'&quot;')}" title="Delete preset">${phqIco('trash')}</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <select class="form-input saved-target" data-id="${p.id}" style="flex:1;min-width:120px">${displayOptions}</select>
          <button class="btn saved-apply-current" data-id="${p.id}" style="background:var(--accent);border:none;color:#fff;border-radius:10px;padding:8px 12px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap">Apply to selected</button>
          <button class="btn saved-apply-new" data-id="${p.id}" data-name="${(p.name||'').replace(/"/g,'&quot;')}" style="background:var(--card);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px 12px;font-size:13px;cursor:pointer;white-space:nowrap">Create new display</button>
        </div>
      </div>`;
  }).join('');

  list.querySelectorAll('.saved-apply-current').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const target = list.querySelector(`.saved-target[data-id="${id}"]`).value;
      const targetName = list.querySelector(`.saved-target[data-id="${id}"] option:checked`).textContent;
      if (!await appConfirm(`Apply this layout onto "${targetName}"? Its current arrangement and theme will be replaced.`)) return;
      const r = await apiFetch(`/api/saved-layouts/${id}/apply`, {
        method: 'POST', body: JSON.stringify({ mode: 'current', display: target }),
      });
      if (r && r.error) { showToast('❌ ' + r.error); return; }
      cachedDisplays = null;
      showToast(`Applied to ${targetName} ✓`);
    });
  });

  list.querySelectorAll('.saved-apply-new').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const defaultName = btn.dataset.name;
      const name = await appPrompt('Create a new display from this layout.\n\nName it:', defaultName);
      if (name === null) return;
      const r = await apiFetch(`/api/saved-layouts/${id}/apply`, {
        method: 'POST', body: JSON.stringify({ mode: 'new', name: name.trim() || defaultName }),
      });
      if (r && r.error) { showToast('❌ ' + r.error); return; }
      cachedDisplays = null;
      showToast(`"${name.trim() || defaultName}" created ✓`);
      renderLayoutSavedSubTab();
    });
  });

  list.querySelectorAll('.saved-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await deleteWithUndo(`/api/saved-layouts/${btn.dataset.id}`, 'Template deleted', loadSavedLayouts);
    });
  });
}

