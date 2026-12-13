// Rotating widgets in the control app: widgets that share one space and take turns on the wall.
// A rotation is just widgets that carry the same rotGroup (see public/js/display/14-widget-rotation.js for how the wall plays it).
// The layout editor shows one box per rotation (the member being edited) with a "2 of 3" badge; the others wait behind it.
// Everything here edits the plain fields on the widgets; the layout API and the saved layouts carry them as they are.
const APP_ROT_DEFAULT_SECONDS = 15, APP_ROT_MIN_SECONDS = 3, APP_ROT_MAX_SECONDS = 600;
const APP_ROT_FIELDS = ['rotGroup', 'rotOrder', 'rotEvery', 'rotFx', 'rotSkipEmpty', 'rotSync', 'rotNoDots', 'rotSeconds', 'rotFrom', 'rotTo', 'rotDays', 'rotHold'];

function appRotClear(w) { for (const f of APP_ROT_FIELDS) delete w[f]; }
function appRotMembers(gid) {
  return layoutWidgets.filter((m) => m.rotGroup === gid).sort((a, b) => (a.rotOrder || 0) - (b.rotOrder || 0));
}
function appRotRenumber(list) { list.forEach((m, i) => { m.rotOrder = i; }); }

// The member shown in the editor for each rotation: the selected one if it belongs to the rotation, else the first.
function appRotFront(gid) {
  const list = appRotMembers(gid);
  return list.find((m) => m.id === selectedId) || list[0] || null;
}
function appRotIsFront(w) {
  if (!w.rotGroup) return true;
  const f = appRotFront(w.rotGroup);
  return !f || f === w || appRotMembers(w.rotGroup).length < 2;
}

// Keeps the data tidy before every redraw and save: a rotation of one is just a widget, the order is 0..n-1,
// and every member sits in the same space with the same timing as the one being edited.
function appRotNormalize() {
  const groups = new Map();
  for (const w of layoutWidgets) if (w.rotGroup) { if (!groups.has(w.rotGroup)) groups.set(w.rotGroup, []); groups.get(w.rotGroup).push(w); }
  for (const [gid, raw] of groups) {
    if (raw.length < 2) { appRotClear(raw[0]); continue; }
    const list = appRotMembers(gid);
    appRotRenumber(list);
    const anchor = list.find((m) => m.id === selectedId) || list[0];
    for (const m of list) {
      if (m === anchor) continue;
      m.x = anchor.x; m.y = anchor.y; m.w = anchor.w; m.h = anchor.h;
      m.rotEvery = anchor.rotEvery; m.rotFx = anchor.rotFx; m.rotSkipEmpty = anchor.rotSkipEmpty;
      if (anchor.rotSync === true) m.rotSync = true; else delete m.rotSync;
      if (anchor.rotNoDots === true) m.rotNoDots = true; else delete m.rotNoDots;
    }
  }
}

// Called after a drag or resize so the other members follow right away.
function appRotSyncGeometry(w) {
  if (!w || !w.rotGroup) return;
  for (const m of appRotMembers(w.rotGroup)) if (m !== w) { m.x = w.x; m.y = w.y; m.w = w.w; m.h = w.h; }
}

// Puts w into target's rotation (a new one if target had none): same space, same size, last in the order.
function appRotJoin(w, target) {
  if (!w || !target || w === target) return;
  if (w.rotGroup) appRotLeave(w, true);
  let gid = target.rotGroup;
  if (!gid || appRotMembers(gid).length < 1) {
    gid = 'rg_' + Math.random().toString(36).slice(2, 6);
    appRotClear(target);
    target.rotGroup = gid; target.rotOrder = 0; target.rotEvery = APP_ROT_DEFAULT_SECONDS; target.rotFx = 'fade'; target.rotSkipEmpty = true;
  }
  const count = appRotMembers(gid).length;
  w.rotGroup = gid; w.rotOrder = count; w.rotEvery = target.rotEvery; w.rotFx = target.rotFx; w.rotSkipEmpty = target.rotSkipEmpty; if (target.rotSync === true) w.rotSync = true; else delete w.rotSync;
  if (target.rotNoDots === true) w.rotNoDots = true; else delete w.rotNoDots;
  delete w.rotSeconds;
  w.x = target.x; w.y = target.y; w.w = target.w; w.h = target.h;
}

// Takes w out of its rotation. It keeps its place, nudged so it is not hidden under the others.
function appRotLeave(w, quiet) {
  const gid = w.rotGroup;
  appRotClear(w);
  const rest = appRotMembers(gid);
  appRotRenumber(rest);
  if (rest.length === 1) appRotClear(rest[0]);
  if (!quiet) { w.x = Math.min(100 - w.w, w.x + 3); w.y = Math.min(100 - w.h, w.y + 3); }
}

const appRotDayName = (d) => new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: 'short' });   // 0 = Sunday, in the viewer's language
function appRotName(w) {
  const def = WIDGET_DEFS.find((d) => d.type === w.type) || { icon: '?', label: w.type };
  let label = def.label;
  if (w.type === 'text' && (w.textContent || '').trim()) label = (w.textContent).trim().slice(0, 24);
  const same = layoutWidgets.filter((x) => x.type === w.type);
  if (same.length > 1 && !(w.type === 'text' && (w.textContent || '').trim())) label += ' (' + (same.indexOf(w) + 1) + ')';
  return def.icon + ' ' + label;
}
function appRotEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// The small "‹ 2 of 3 ›" on the box in the layout editor. Tapping an arrow selects the neighbor, which brings it to the front.
function appRotBadge(el, w) {
  if (!w.rotGroup) return;
  const list = appRotMembers(w.rotGroup);
  if (list.length < 2) return;
  const i = list.indexOf(w);
  const badge = document.createElement('div');
  badge.className = 'w-rot-badge';
  badge.innerHTML = '<button type="button" class="w-rot-prev"></button><span class="w-rot-count">🔄 ' + (i + 1) + '/' + list.length + '</span><button type="button" class="w-rot-next"></button>';
  const prev = badge.querySelector('.w-rot-prev'), next = badge.querySelector('.w-rot-next');
  prev.textContent = '‹'; next.textContent = '›';
  prev.setAttribute('aria-label', 'Previous'); next.setAttribute('aria-label', 'Next');
  const go = (d) => selectWidget(list[(i + d + list.length) % list.length].id);
  for (const [btn, d] of [[prev, -1], [next, 1]]) {
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); go(d); });
  }
  el.appendChild(badge);
}

// The "Rotation" card in the widget's settings panel.
function rotationSectionHtml(w) {
  const list = w.rotGroup ? appRotMembers(w.rotGroup) : [];
  const rotating = list.length > 1;
  const typeOpts = '<option value="">Choose a widget…</option>' + WIDGET_DEFS.filter((d) => d.type !== 'sports').map((d) => '<option value="' + appRotEsc(d.type) + '">' + appRotEsc(d.icon + ' ' + d.label) + '</option>').join('');
  let html = '<div class="settings-row" id="rot-section"><label>🔄 Rotation</label>'
    + '<div class="rot-hint">Show this widget and other widgets one at a time in the same space, changing every few seconds.</div>';
  if (rotating) {
    const rows = list.map((m, i) => '<div class="rot-member' + (m === w ? ' current' : '') + '" data-id="' + appRotEsc(m.id) + '"><button type="button" class="rot-member-name">' + (i + 1) + '. ' + appRotEsc(appRotName(m)) + '</button>'
      + '<button type="button" class="rot-up"' + (i === 0 ? ' disabled' : '') + '>▲</button><button type="button" class="rot-down"' + (i === list.length - 1 ? ' disabled' : '') + '>▼</button></div>').join('');
    const fx = list[0].rotFx === 'slide' || list[0].rotFx === 'none' ? list[0].rotFx : 'fade';
    html += '<div class="rot-sub">In this rotation</div>' + rows
      + '<div class="rot-line"><span>Seconds each</span><input class="form-input" id="app-rot-every" type="number" min="' + APP_ROT_MIN_SECONDS + '" max="' + APP_ROT_MAX_SECONDS + '" value="' + (Number(list[0].rotEvery) || APP_ROT_DEFAULT_SECONDS) + '"></div>'
      + '<div class="rot-line"><span>Effect</span><select class="form-input" id="app-rot-fx"><option value="fade"' + (fx === 'fade' ? ' selected' : '') + '>Fade</option><option value="slide"' + (fx === 'slide' ? ' selected' : '') + '>Slide</option><option value="none"' + (fx === 'none' ? ' selected' : '') + '>None</option></select></div>'
      + '<label class="rot-check"><span>Skip ones with nothing to show</span><input type="checkbox" id="app-rot-skip"' + (list[0].rotSkipEmpty === false ? '' : ' checked') + '></label>'
      + '<label class="rot-check"><span>Show the dots at the bottom</span><input type="checkbox" id="app-rot-dots"' + (list[0].rotNoDots === true ? '' : ' checked') + '></label><div class="rot-hint">The small dots that show which one is on. Without them, swipe the widget on the wall to move between them.</div>'
      + (new Set(layoutWidgets.filter((m) => m.rotGroup && m.rotGroup !== w.rotGroup).map((m) => m.rotGroup)).size ? '<label class="rot-check"><span>Change at the same time as my other rotations</span><input type="checkbox" id="app-rot-sync"' + (list[0].rotSync === true ? ' checked' : '') + '></label><div class="rot-hint" id="app-rot-sync-note">It only changes at the same time as other rotations that have this box ticked too.</div>' : '')
      + '<div class="rot-sub">This widget</div>'
      + '<div class="rot-line"><span>Show this one for (seconds)</span><input class="form-input" id="app-rot-own" type="number" min="' + APP_ROT_MIN_SECONDS + '" max="' + APP_ROT_MAX_SECONDS + '" value="' + (Number(w.rotSeconds) >= APP_ROT_MIN_SECONDS ? Number(w.rotSeconds) : '') + '"></div>'
      + (w.type === 'gamehub' ? '<label class="rot-check"><span>Stay on this while a game is on</span><input type="checkbox" id="app-rot-hold"' + (w.rotHold === true ? ' checked' : '') + '></label><div class="rot-hint">While one of this widget\'s teams or leagues is playing (from the minutes before the start to the minutes after the final), the rotation stays on it. A touch on the wall still moves it for a minute.</div>' : '')
      + '<div class="rot-sub">Schedule</div>'
      + '<div class="rot-line"><span>Show only from</span><input class="form-input" id="app-rot-from" type="time" value="' + appRotEsc(w.rotFrom || '') + '"></div>'
      + '<div class="rot-line"><span>until</span><input class="form-input" id="app-rot-to" type="time" value="' + appRotEsc(w.rotTo || '') + '"></div>'
      + '<div class="rot-line"><span>On these days</span></div><div class="rot-days">' + [0, 1, 2, 3, 4, 5, 6].map((d) => '<button type="button" class="rot-day' + ((Array.isArray(w.rotDays) && w.rotDays.includes(d)) ? ' on' : '') + '" data-d="' + d + '">' + appRotDayName(d) + '</button>').join('') + '</div>'
      + '<button type="button" class="icon-btn rot-out" id="app-rot-out">Take this one out of the rotation</button>';
  }
  html += '<div class="rot-sub">Add another</div><div class="rot-line"><select class="form-input" id="app-rot-new">' + typeOpts + '</select><button type="button" class="icon-btn" id="app-rot-new-btn">Add</button></div></div>';
  return html;
}

// Wires the card. Every change edits the widgets, then redraws the canvas and the panel.
function wireRotationSection(w) {
  const $r = (id) => document.getElementById(id);
  const commit = (selectId) => {
    if (selectId !== undefined) selectedId = selectId;
    appRotNormalize();
    rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel();
  };
  const byId = (v) => layoutWidgets.find((x) => String(x.id) === String(v));
  const members = () => (w.rotGroup ? appRotMembers(w.rotGroup) : []);
  const setAll = (field, value) => { snapshotLayout(); members().forEach((m) => { m[field] = value; }); commit(w.id); };
  const every = $r('app-rot-every'), fx = $r('app-rot-fx'), skip = $r('app-rot-skip'), own = $r('app-rot-own'), out = $r('app-rot-out');
  if (every) every.addEventListener('change', () => setAll('rotEvery', Math.max(APP_ROT_MIN_SECONDS, Math.min(APP_ROT_MAX_SECONDS, parseInt(every.value, 10) || APP_ROT_DEFAULT_SECONDS))));
  if (fx) fx.addEventListener('change', () => setAll('rotFx', fx.value));
  if (skip) skip.addEventListener('change', () => setAll('rotSkipEmpty', skip.checked));
  const dotsBox = $r('app-rot-dots');
  if (dotsBox) dotsBox.addEventListener('change', () => { snapshotLayout(); members().forEach((m) => { if (dotsBox.checked) delete m.rotNoDots; else m.rotNoDots = true; }); commit(w.id); });
  const holdBox = $r('app-rot-hold');
  if (holdBox) holdBox.addEventListener('change', () => { snapshotLayout(); if (holdBox.checked) w.rotHold = true; else delete w.rotHold; commit(w.id); if (typeof ghHintRefresh === 'function') ghHintRefresh(w); });
  const syncBox = $r('app-rot-sync');
  if (syncBox) syncBox.addEventListener('change', () => { snapshotLayout(); members().forEach((m) => { if (syncBox.checked) m.rotSync = true; else delete m.rotSync; }); commit(w.id); });
  const schedule = (field, value) => { snapshotLayout(); if (value) w[field] = value; else delete w[field]; commit(w.id); };
  const fromIn = $r('app-rot-from'), toIn = $r('app-rot-to');
  if (fromIn) fromIn.addEventListener('change', () => schedule('rotFrom', fromIn.value));
  if (toIn) toIn.addEventListener('change', () => schedule('rotTo', toIn.value));
  document.querySelectorAll('#rot-section .rot-day').forEach((b) => b.addEventListener('click', () => {
    const d = Number(b.dataset.d), cur = Array.isArray(w.rotDays) ? w.rotDays.slice() : [];
    const next = cur.includes(d) ? cur.filter((x) => x !== d) : cur.concat(d).sort();
    schedule('rotDays', next.length ? next : '');
  }));
  if (own) own.addEventListener('change', () => {
    snapshotLayout();
    const v = parseInt(own.value, 10);
    if (v >= APP_ROT_MIN_SECONDS) w.rotSeconds = Math.min(APP_ROT_MAX_SECONDS, v); else delete w.rotSeconds;
    commit(w.id);
  });
  if (out) out.addEventListener('click', () => { snapshotLayout(); appRotLeave(w); commit(w.id); });
  document.querySelectorAll('#rot-section .rot-member').forEach((row) => {
    const m = byId(row.dataset.id), l = members();
    const move = (d) => { const i = l.indexOf(m), j = i + d; if (j < 0 || j >= l.length) return; snapshotLayout(); [l[i], l[j]] = [l[j], l[i]]; appRotRenumber(l); commit(w.id); };
    row.querySelector('.rot-member-name').addEventListener('click', () => { if (m && m !== w) selectWidget(m.id); });
    row.querySelector('.rot-up').addEventListener('click', () => move(-1));
    row.querySelector('.rot-down').addEventListener('click', () => move(1));
  });
  const addBtn = $r('app-rot-new-btn'), addType = $r('app-rot-new');
  if (addBtn) addBtn.addEventListener('click', () => {
    const def = WIDGET_DEFS.find((d) => d.type === addType.value);
    if (!def) { showToast('Choose a widget to add'); return; }
    snapshotLayout();
    const nw = newWidgetOfType(def);
    layoutWidgets.push(nw);
    appRotJoin(nw, w);
    commit(nw.id);
    showToast(def.label + ' added to the rotation');
  });
}

// ── "Show only when": a widget that appears only while a Home Assistant entity is in a state (w.showWhen = { entityId, op, value, also: [more entity ids], and: [{ entityId, op, value }, ...] }; the wall decides, see
// haConditionMet in public/js/display/14-widget-rotation.js). The card sits under Rotation in every widget's settings panel. 'also' devices count too (any one is enough), and
// 'happened in the last' is for devices that report the time of their last event (a doorbell's ring or motion).
const APP_COND_OPS = [['eq', 'is'], ['ne', 'is not'], ['above', 'is above'], ['below', 'is below'], ['recent', 'happened in the last (seconds)']];
function appCondName(id) {
  const ent = typeof cachedHaEntities !== 'undefined' && Array.isArray(cachedHaEntities) ? cachedHaEntities.find((e) => e.entity_id === id) : null;
  return (ent && ent.friendly_name) || id;
}
// One-tap shortcuts for the two cards below. A device preset fills in the whole "Show only when" condition from what Home Assistant has (everyone who is a person, the sun), so nobody has to
// find the entity; it appears only when those entities exist. A time preset sets From/Until/days. Both replace what was there before (Undo in the layout editor brings it back).
function appCondPresets(entities) {
  const list = Array.isArray(entities) ? entities : [];
  const people = list.map((e) => e && e.entity_id).filter((id) => /^person\./.test(id || ''));
  const out = [];
  if (people.length) {
    out.push({ key: 'home', label: 'Someone is home', showWhen: Object.assign({ entityId: people[0], op: 'eq', value: 'home' }, people.length > 1 ? { also: people.slice(1, 7) } : {}) });
    out.push({ key: 'away', label: 'Nobody is home', showWhen: Object.assign({ entityId: people[0], op: 'ne', value: 'home' }, people.length > 1 ? { and: people.slice(1, 5).map((id) => ({ entityId: id, op: 'ne', value: 'home' })) } : {}) });
  }
  if (list.some((e) => e && e.entity_id === 'sun.sun')) {
    out.push({ key: 'dark', label: 'After dark', showWhen: { entityId: 'sun.sun', op: 'eq', value: 'below_horizon' } });
    out.push({ key: 'day', label: 'In daylight', showWhen: { entityId: 'sun.sun', op: 'eq', value: 'above_horizon' } });
  }
  return out;
}
const APP_SCHED_PRESETS = [
  { key: 'morning', label: 'Mornings', from: '05:00', to: '10:00' },
  { key: 'evening', label: 'Evenings', from: '17:00', to: '22:00' },
  { key: 'night', label: 'Overnight', from: '22:00', to: '06:00' },
  { key: 'weekdays', label: 'Weekdays', days: [1, 2, 3, 4, 5] },
  { key: 'weekends', label: 'Weekends', days: [0, 6] },
];
function appApplySchedPreset(w, p) {
  delete w.showFrom; delete w.showTo; delete w.showDays;
  if (p.from) w.showFrom = p.from;
  if (p.to) w.showTo = p.to;
  if (p.days) w.showDays = p.days.slice();
}
const appPresetChips = (items, attr) => items.map((p) => '<button type="button" class="cond-chip" ' + attr + '="' + p.key + '">' + appRotEsc(p.label) + '</button>').join('');
function conditionSectionHtml(w) {
  const c = w.showWhen && w.showWhen.entityId ? w.showWhen : null;
  const ent = c && typeof cachedHaEntities !== 'undefined' && Array.isArray(cachedHaEntities) ? cachedHaEntities.find((e) => e.entity_id === c.entityId) : null;
  const label = c ? appCondName(c.entityId) : 'Choose an entity…';
  const also = c && Array.isArray(c.also) ? c.also : [];
  let html = '<div class="settings-row" id="cond-section"><label>🏠 Show only when</label>'
    + '<div class="rot-hint">Show this widget only while a Home Assistant device is in a certain state, for example a camera only while the doorbell is on. The rest of the time it is hidden (Live Edit shows it dimmed).</div>'
    + '<div class="cond-quick" id="cond-presets-wrap" style="display:none"><span class="rot-hint">Quick set</span><div class="cond-chips" id="cond-presets"></div></div>'
    + '<button type="button" class="form-input" id="app-cond-entity" style="text-align:left;cursor:pointer;margin-bottom:8px;' + (c ? '' : 'color:var(--muted)') + '">' + appRotEsc(label) + '</button>';
  if (c) {
    const isRecent = c.op === 'recent';
    html += also.map((id, i) => '<div class="rot-line"><span class="rot-hint" style="flex:1;margin:0">or ' + appRotEsc(appCondName(id)) + '</span><button type="button" class="icon-btn app-cond-also-rm" data-i="' + i + '" aria-label="Remove">✕</button></div>').join('')
      + '<button type="button" class="icon-btn" id="app-cond-add" style="margin-bottom:8px">+ Or another device</button>'
      + '<div class="rot-line"><select class="form-input" id="app-cond-op" style="flex:' + (isRecent ? '1 1 100%' : '0 0 38%') + '">'
      + APP_COND_OPS.map(([v, t]) => '<option value="' + v + '"' + ((c.op || 'eq') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>'
      + '<input class="form-input" id="app-cond-value" list="app-cond-values" value="' + appRotEsc(c.value == null ? '' : c.value) + '" style="flex:1 1 ' + (isRecent ? '100%' : '0') + ';min-width:0">'
      + (isRecent ? '' : '<datalist id="app-cond-values">' + [...new Set([ent && ent.state, 'on', 'off', 'home', 'not_home', 'open', 'closed', 'locked', 'unlocked'].filter(Boolean))].map((v) => '<option value="' + appRotEsc(v) + '">').join('') + '</datalist>') + '</div>'
      + '<div class="rot-hint">' + (isRecent ? 'Shows for this many seconds after a ring, motion or other event, then hides again.' : (ent ? 'Now: ' + appRotEsc(ent.state) : '')) + '</div>'
      + (Array.isArray(c.and) ? c.and : []).map((a, i) => '<div class="rot-hint" style="margin:10px 0 0;font-weight:600">and ' + appRotEsc(appCondName(a.entityId)) + '</div>'
        + '<div class="rot-line"><select class="form-input app-cond-and-op" data-i="' + i + '" style="flex:0 0 38%">' + APP_COND_OPS.map(([v, t]) => '<option value="' + v + '"' + ((a.op || 'eq') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>'
        + '<input class="form-input app-cond-and-val" data-i="' + i + '" value="' + appRotEsc(a.value == null ? '' : a.value) + '" placeholder="' + (a.op === 'recent' ? '60' : 'on') + '" style="flex:1 1 0;min-width:0">'
        + '<button type="button" class="icon-btn app-cond-and-rm" data-i="' + i + '" aria-label="Remove">✕</button></div>').join('')
      + ((Array.isArray(c.and) ? c.and.length : 0) < 4 ? '<button type="button" class="icon-btn" id="app-cond-and-add" style="margin:8px 0">+ And another condition</button>' : '')
      + '<div class="rot-hint">With "and", the widget shows only while the first condition holds (or any of its "or" devices) and every "and" condition holds too.</div>'
      + '<button type="button" class="icon-btn rot-out" id="app-cond-clear">Remove the condition</button>';
  }
  html += '</div>';
  // the time schedule works with or without a condition above; when both are set, both have to hold
  const days = Array.isArray(w.showDays) ? w.showDays : [];
  html += '<div class="settings-row" id="sched-section"><label>🕒 Show only at certain times</label>'
    + '<div class="rot-hint">Show this widget only between these times and on these days. If it also has a "Show only when" condition, both have to be true. Live Edit shows it dimmed outside its times.</div>'
    + '<div class="cond-quick"><span class="rot-hint">Quick set</span><div class="cond-chips" id="sched-presets">' + appPresetChips(APP_SCHED_PRESETS, 'data-sp') + '</div></div>'
    + '<div class="rot-line"><span>From</span><input class="form-input" id="app-show-from" type="time" value="' + appRotEsc(w.showFrom || '') + '"></div>'
    + '<div class="rot-line"><span>Until</span><input class="form-input" id="app-show-to" type="time" value="' + appRotEsc(w.showTo || '') + '"></div>'
    + '<div class="rot-line"><span>On these days</span></div><div class="rot-days">' + [0, 1, 2, 3, 4, 5, 6].map((d) => '<button type="button" class="rot-day' + (days.includes(d) ? ' on' : '') + '" data-d="' + d + '">' + appRotDayName(d) + '</button>').join('') + '</div>'
    + ((w.showFrom || w.showTo || days.length) ? '<button type="button" class="icon-btn" id="app-show-clear" style="width:100%;height:auto;padding:8px 10px;margin:6px 0;font-size:12px">Show at any time</button>' : '')
    + '</div>';
  return html;
}
function wireConditionSection(w) {
  const $c = (id) => document.getElementById(id);
  const btn = $c('app-cond-entity');
  if (!btn) return;
  const save = (redraw) => { autoSaveLayout(); if (redraw) drawWidgetSettingsPanel(); };
  const sched = (field, value) => { snapshotLayout(); if (value && (!Array.isArray(value) || value.length)) w[field] = value; else delete w[field]; save(true); };
  document.querySelectorAll('#sched-presets [data-sp]').forEach((b) => b.addEventListener('click', () => {
    const p = APP_SCHED_PRESETS.find((x) => x.key === b.dataset.sp); if (!p) return;
    snapshotLayout(); appApplySchedPreset(w, p); save(true); showToast('Times set');
  }));
  const wireDevicePresets = (entities) => {
    const wrap = $c('cond-presets-wrap'), box = $c('cond-presets'); if (!wrap || !box) return;
    const presets = appCondPresets(entities);
    if (!presets.length) return;
    box.innerHTML = appPresetChips(presets, 'data-cp'); wrap.style.display = '';
    box.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => {
      const p = presets.find((x) => x.key === b.dataset.cp); if (!p) return;
      snapshotLayout(); w.showWhen = JSON.parse(JSON.stringify(p.showWhen)); save(true); showToast('Condition set');
    }));
  };
  if (Array.isArray(cachedHaEntities)) wireDevicePresets(cachedHaEntities);
  else apiFetch('/api/ha/entities').then((r) => { if (Array.isArray(r)) { cachedHaEntities = r; wireDevicePresets(r); } }).catch(() => {});
  const showFrom = $c('app-show-from'), showTo = $c('app-show-to');
  if (showFrom) showFrom.addEventListener('change', () => sched('showFrom', showFrom.value));
  if (showTo) showTo.addEventListener('change', () => sched('showTo', showTo.value));
  document.querySelectorAll('#sched-section .rot-day').forEach((b) => b.addEventListener('click', () => {
    const d = Number(b.dataset.d), cur = Array.isArray(w.showDays) ? w.showDays.slice() : [];
    sched('showDays', cur.includes(d) ? cur.filter((x) => x !== d) : cur.concat(d).sort());
  }));
  const showClear = $c('app-show-clear');
  if (showClear) showClear.addEventListener('click', () => { snapshotLayout(); delete w.showFrom; delete w.showTo; delete w.showDays; save(true); });
  const andAdd = $c('app-cond-and-add');
  if (andAdd) andAdd.addEventListener('click', () => openHaEntitySearch({
    current: '',
    onPick: (id) => {
      if (!id) return;
      snapshotLayout();
      const e = (Array.isArray(cachedHaEntities) ? cachedHaEntities : []).find((x) => x.entity_id === id);
      const list = Array.isArray(w.showWhen.and) ? w.showWhen.and : [];
      w.showWhen.and = list.concat({ entityId: id, op: /^event\./.test(id) ? 'recent' : 'eq', value: /^event\./.test(id) ? '60' : ((e && e.state) || 'on') }).slice(0, 4);
      save(true);
    },
  }));
  document.querySelectorAll('.app-cond-and-op').forEach((sel) => sel.addEventListener('change', () => {
    const a = w.showWhen.and[Number(sel.dataset.i)]; if (!a) return;
    snapshotLayout(); const was = a.op === 'recent'; a.op = sel.value;
    if (sel.value === 'recent' && !was) a.value = '60'; else if (sel.value !== 'recent' && was) a.value = 'on';
    save(true);
  }));
  document.querySelectorAll('.app-cond-and-val').forEach((inp) => inp.addEventListener('change', () => {
    const a = w.showWhen.and[Number(inp.dataset.i)]; if (!a) return;
    snapshotLayout(); a.value = inp.value.trim(); save(false);
  }));
  document.querySelectorAll('.app-cond-and-rm').forEach((b) => b.addEventListener('click', () => {
    snapshotLayout();
    const list = (w.showWhen.and || []).filter((_, i) => i !== Number(b.dataset.i));
    if (list.length) w.showWhen.and = list; else delete w.showWhen.and;
    save(true);
  }));
  btn.addEventListener('click', () => openHaEntitySearch({
    current: (w.showWhen && w.showWhen.entityId) || '',
    onPick: (id) => {
      snapshotLayout();
      const e = (Array.isArray(cachedHaEntities) ? cachedHaEntities : []).find((x) => x.entity_id === id);
      const same = w.showWhen && w.showWhen.entityId === id;
      const isEvent = /^event\./.test(id);                      // an event entity's state is the time of its last event: "happened in the last" is what makes sense
      w.showWhen = same ? w.showWhen : (isEvent ? { entityId: id, op: 'recent', value: '60' } : { entityId: id, op: 'eq', value: (e && e.state) || 'on' });
      save(true);
    },
  }));
  const add = $c('app-cond-add');
  if (add) add.addEventListener('click', () => openHaEntitySearch({
    current: '',
    onPick: (id) => {
      snapshotLayout();
      const list = Array.isArray(w.showWhen.also) ? w.showWhen.also : [];
      if (id && id !== w.showWhen.entityId && !list.includes(id)) w.showWhen.also = list.concat(id).slice(0, 6);
      save(true);
    },
  }));
  document.querySelectorAll('.app-cond-also-rm').forEach((b) => b.addEventListener('click', () => {
    snapshotLayout();
    const list = (w.showWhen.also || []).filter((_, i) => i !== Number(b.dataset.i));
    if (list.length) w.showWhen.also = list; else delete w.showWhen.also;
    save(true);
  }));
  const op = $c('app-cond-op'), val = $c('app-cond-value'), clear = $c('app-cond-clear');
  if (op) op.addEventListener('change', () => {
    snapshotLayout(); const was = w.showWhen.op === 'recent'; w.showWhen.op = op.value;
    if (op.value === 'recent' && !was) w.showWhen.value = '60'; else if (op.value !== 'recent' && was) w.showWhen.value = 'on';
    save(true);
  });
  if (val) val.placeholder = (w.showWhen && w.showWhen.op === 'recent') ? '60' : 'on';
  if (val) val.addEventListener('change', () => { snapshotLayout(); w.showWhen.value = val.value.trim(); save(false); });
  if (clear) clear.addEventListener('click', () => { snapshotLayout(); delete w.showWhen; save(true); });
}
