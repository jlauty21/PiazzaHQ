// Scheduled themes, control-app side (feedback #71): rules like "Fall Leaves from Oct 1 to Nov 30 every year" or "Birthday theme on the days around any event with Birthday in its name".
// Lives inside the theme studio (19-theme-studio.js) as a second view. Server side: src/theme-rules.js, which does the switching on the host.
const TSC_MONTHS = (window.i18n && i18n.months('long')) || ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TSC_MONTHS_SHORT = (window.i18n && i18n.months('short')) || ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let _tsc = null;          // { rules, displays, themes, work, id }
const tscMD = (md) => {
  const m = /^(\d{2})-(\d{2})$/.exec(md || '');
  if (!m) return '';
  if (window.i18n && i18n.lang !== 'en') return i18n.date(new Date(2024, Number(m[1]) - 1, Number(m[2])), 'monthDay');     // the language's own order (1. Okt.)
  return `${TSC_MONTHS_SHORT[Number(m[1]) - 1]} ${Number(m[2])}`;
};

async function tscLoad() {
  const [rules, displays, mine, built] = await Promise.all([
    apiFetch('/api/theme-rules').catch(() => []), apiFetch('/api/displays').catch(() => []), apiFetch('/api/theme-recipes').catch(() => []), apiFetch('/api/templates').catch(() => [])]);
  const themes = [
    ...(Array.isArray(mine) ? mine : []).map((t) => ({ value: 'recipe:' + t.id, label: t.name, group: 'My themes' })),
    ...(Array.isArray(built) ? built : []).filter((t) => !['photoframe', 'dailydigest', 'commandcenter', 'backtoschool'].includes(t.id)).map((t) => ({ value: t.id, label: t.name, group: 'Ready-made' }))];
  _tsc = { rules: Array.isArray(rules) ? rules : [], displays: Array.isArray(displays) ? displays : [], themes, work: null, id: null };
}
const tscThemeName = (v) => { const t = _tsc.themes.find((x) => x.value === v); return t ? t.label : 'a theme that is gone'; };
const tscWhen = (r) => r.kind === 'dates' ? `${tscMD(r.start)} to ${tscMD(r.end)}, every year`
  : (r.days_before === 0 ? `On the day of events with “${r.match}”` : r.days_before === 1 ? `1 day before and during events with “${r.match}”` : `${r.days_before} days before and during events with “${r.match}”`);
const tscWhere = (r) => (!r.displays.length ? 'all layouts' : r.displays.map((id) => { const d = _tsc.displays.find((x) => x.id === id); return d ? d.name : null; }).filter(Boolean).join(', ') || 'no layout');

async function tsShowSchedule() {
  _ts.view = 'sched';
  $('ts-title').textContent = 'Schedule themes';
  tsSetBody('<div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div>');
  await tscLoad();
  const row = (r) => `
    <div class="tsc-row" data-id="${r.id}" style="display:flex;gap:10px;align-items:center;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:8px 10px;${r.enabled ? '' : 'opacity:.6'}">
      <div style="flex:1 1 auto;min-width:0">
        <div style="font-size:14px;font-weight:600">${escapeHtml(r.name)}${r.active_now ? ' <span style="font-size:11px;font-weight:600;color:var(--accent)">On now</span>' : ''}${!r.enabled ? ' <span style="font-size:11px;color:var(--muted)">Paused</span>' : ''}</div>
        <div style="font-size:12px;color:var(--muted)">${escapeHtml(tscWhen(r))} · ${escapeHtml(r.missing_theme ? 'its theme is gone, pick another' : tscThemeName(r.theme))} · ${escapeHtml(tscWhere(r))}</div>
      </div>
      <button type="button" class="tsc-toggle" style="${tsBtn()}">${r.enabled ? 'Pause' : 'Resume'}</button>
      <button type="button" class="tsc-edit" style="${tsBtn()}">Change</button>
      <button type="button" class="tsc-del" style="${tsBtn()};color:var(--danger,#e85454);border-color:var(--danger,#e85454)">Delete</button>
    </div>`;
  tsSetBody(`
    <p style="font-size:12.5px;color:var(--muted);margin:0 0 10px">Pick a theme for a time of year, or for the days around a calendar event. When it starts, the layouts you choose switch to it, and when it ends they go back to what they had. If you change a theme yourself while a schedule is on, the schedule leaves that layout alone until it ends.</p>
    <div id="tsc-list" style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto">${_tsc.rules.length ? _tsc.rules.map(row).join('') : '<div style="font-size:13px;color:var(--muted)">No schedules yet.</div>'}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button type="button" id="tsc-new" style="${tsBtn('main')}">Add a schedule</button><button type="button" id="ts-back" style="${tsBtn()}">Back to my themes</button></div>`);
}

function tscMonthDay(prefix, md) {
  const m = /^(\d{2})-(\d{2})$/.exec(md || '') || [null, '01', '01'];
  return `<select class="form-input" id="${prefix}-m" style="width:auto">${TSC_MONTHS.map((n, i) => `<option value="${String(i + 1).padStart(2, '0')}"${Number(m[1]) === i + 1 ? ' selected' : ''}>${n}</option>`).join('')}</select>
    <select class="form-input" id="${prefix}-d" style="width:auto">${Array.from({ length: 31 }, (_, i) => `<option value="${String(i + 1).padStart(2, '0')}"${Number(m[2]) === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>`;
}
function tscShowEditor() {
  _ts.view = 'sched-edit';
  const w = _tsc.work;
  $('ts-title').textContent = _tsc.id ? 'Change schedule' : 'Add a schedule';
  const groups = ['My themes', 'Ready-made'].map((g) => { const items = _tsc.themes.filter((t) => t.group === g); return items.length ? `<optgroup label="${g}">${items.map((t) => `<option value="${escapeHtml(t.value)}"${t.value === w.theme ? ' selected' : ''}>${escapeHtml(t.label)}</option>`).join('')}</optgroup>` : ''; }).join('');
  tsSetBody(`
    <div class="settings-row"><label>Name</label><input class="form-input" id="tsc-name" maxlength="60" value="${escapeHtml(w.name)}" placeholder="Fall leaves"></div>
    <div class="settings-row"><label>Theme</label><select class="form-input" id="tsc-theme">${groups}</select></div>
    <div class="settings-row"><label>When</label>
      <select class="form-input" id="tsc-kind"><option value="dates"${w.kind === 'dates' ? ' selected' : ''}>A time of year, every year</option><option value="event"${w.kind === 'event' ? ' selected' : ''}>Around a calendar event</option></select></div>
    <div id="tsc-dates" class="settings-row" style="display:${w.kind === 'dates' ? 'block' : 'none'}"><label>From, to (inclusive)</label>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${tscMonthDay('tsc-s', w.start)} <span style="color:var(--muted)">to</span> ${tscMonthDay('tsc-e', w.end)}</div></div>
    <div id="tsc-event" class="settings-row" style="display:${w.kind === 'event' ? 'block' : 'none'}"><label>Events whose name contains</label>
      <input class="form-input" id="tsc-match" maxlength="60" value="${escapeHtml(w.match)}" placeholder="Birthday">
      <label style="margin-top:8px;display:block">Start this many days before <span style="color:var(--muted);font-weight:400">(0 = only on the day, up to 14)</span></label>
      <input class="form-input" id="tsc-days" type="number" min="0" max="14" value="${w.days_before}" style="width:90px"></div>
    <div class="settings-row"><label>Layouts</label>
      <label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="tsc-all"${w.displays.length ? '' : ' checked'}> All layouts</label>
      <div id="tsc-picks" style="display:${w.displays.length ? 'flex' : 'none'};flex-direction:column;gap:4px;margin-top:6px">${_tsc.displays.map((d) => `<label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" class="tsc-disp" value="${d.id}"${w.displays.includes(d.id) ? ' checked' : ''}> ${escapeHtml(d.name)}</label>`).join('')}</div></div>
    <div id="tsc-msg" style="font-size:12.5px;color:var(--muted);min-height:18px"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" id="tsc-save" style="${tsBtn('main')}">Save schedule</button><button type="button" id="tsc-cancel" style="${tsBtn()}">Cancel</button></div>`);
}
function tscRead() {
  const w = _tsc.work;
  w.name = $('tsc-name').value.trim(); w.theme = $('tsc-theme').value; w.kind = $('tsc-kind').value;
  w.start = $('tsc-s-m').value + '-' + $('tsc-s-d').value; w.end = $('tsc-e-m').value + '-' + $('tsc-e-d').value;
  w.match = $('tsc-match').value.trim(); w.days_before = Math.max(0, Math.min(14, parseInt($('tsc-days').value, 10) || 0));
  w.displays = $('tsc-all').checked ? [] : [...document.querySelectorAll('.tsc-disp:checked')].map((x) => Number(x.value));
}
async function tscSave() {
  tscRead();
  const w = _tsc.work, msg = $('tsc-msg');
  if (!w.name) { msg.textContent = 'Give the schedule a name.'; return; }
  if (!$('tsc-all').checked && !w.displays.length) { msg.textContent = 'Pick at least one layout, or choose All layouts.'; return; }
  const body = { name: w.name, kind: w.kind, theme: w.theme, displays: w.displays, enabled: w.enabled !== false };
  if (w.kind === 'dates') { body.start = w.start; body.end = w.end; } else { body.match = w.match; body.days_before = w.days_before; }
  const r = await apiFetch(_tsc.id ? '/api/theme-rules/' + _tsc.id : '/api/theme-rules', { method: _tsc.id ? 'PUT' : 'POST', body: JSON.stringify(body) });
  if (r && r.ok) { cachedDisplays = null; showToast('Schedule saved'); return tsShowSchedule(); }
  msg.textContent = (r && r.error) || 'Could not save. Try again.';
}
(function wireThemeSchedule() {
  const overlay = $('theme-studio-overlay');
  if (!overlay) return;
  overlay.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t || !_ts) return;
    const rowEl = t.closest('.tsc-row'), id = rowEl ? Number(rowEl.dataset.id) : 0;
    if (t.id === 'ts-sched') return tsShowSchedule();
    if (t.id === 'tsc-new') { _tsc.id = null; _tsc.work = { name: '', kind: 'dates', theme: (_tsc.themes[0] || {}).value || '', start: '10-01', end: '11-30', match: '', days_before: 0, displays: [], enabled: true }; return tscShowEditor(); }
    if (t.id === 'tsc-cancel') return tsShowSchedule();
    if (t.id === 'tsc-save') return tscSave();
    if (t.classList.contains('tsc-edit')) { const r = _tsc.rules.find((x) => x.id === id); if (!r) return; _tsc.id = id; _tsc.work = { ...r, displays: r.displays.slice() }; return tscShowEditor(); }
    if (t.classList.contains('tsc-toggle')) { const r = _tsc.rules.find((x) => x.id === id); if (!r) return; await apiFetch('/api/theme-rules/' + id, { method: 'PUT', body: JSON.stringify({ enabled: !r.enabled }) }); cachedDisplays = null; return tsShowSchedule(); }
    if (t.classList.contains('tsc-del')) {
      const r = _tsc.rules.find((x) => x.id === id); if (!r) return;
      if (!await appConfirm(`Delete the schedule "${r.name}"? If it is on now, the layouts go back to the theme they had.`)) return;
      await apiFetch('/api/theme-rules/' + id, { method: 'DELETE' }); cachedDisplays = null; showToast('Schedule deleted'); return tsShowSchedule();
    }
  });
  overlay.addEventListener('change', (e) => {
    if (!_ts || _ts.view !== 'sched-edit') return;
    if (e.target.id === 'tsc-kind') { $('tsc-dates').style.display = e.target.value === 'dates' ? 'block' : 'none'; $('tsc-event').style.display = e.target.value === 'event' ? 'block' : 'none'; }
    if (e.target.id === 'tsc-all') $('tsc-picks').style.display = e.target.checked ? 'none' : 'flex';
  });
})();
