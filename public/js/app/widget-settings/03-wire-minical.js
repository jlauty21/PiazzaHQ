function drawWidgetSettingsPanel_Wire_timer(_c) {
  const { w } = _c;
    if ($('tm-title')) $('tm-title').addEventListener('input', (e) => { w.timerTitle = e.target.value; });
    if ($('tm-minutes')) $('tm-minutes').addEventListener('input', (e) => { w.timerMinutes = parseInt(e.target.value) || 5; });
    document.querySelectorAll('[data-tm-min]').forEach((b) => b.addEventListener('click', () => { $('tm-minutes').value = b.dataset.tmMin; $('tm-minutes').dispatchEvent(new Event('input', { bubbles: true })); }));
    if ($('tm-minutes')) $('tm-minutes').addEventListener('input', () => document.querySelectorAll('[data-tm-min]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.tmMin) === w.timerMinutes))));
    if ($('tm-buttons')) $('tm-buttons').addEventListener('change', (e) => { if (e.target.checked) delete w.timerButtons; else w.timerButtons = false; autoSaveLayout(); });
    if ($('tm-sound')) $('tm-sound').addEventListener('change', (e) => { if (e.target.checked) delete w.timerSound; else w.timerSound = false; autoSaveLayout(); });
    if ($('tm-font-range')) $('tm-font-range').addEventListener('input', (e) => {
      w.timerFontPx = parseInt(e.target.value);
      $('tm-font-val').textContent = w.timerFontPx + 'px';
    });
    if ($('tm-start')) $('tm-start').addEventListener('click', () => {
      const mins = w.timerMinutes || 5;
      w.timerEndsAt = new Date(Date.now() + mins * 60000).toISOString();
      w.timerRemainingSec = null;
      autoSaveLayout();
      drawWidgetSettingsPanel();
    });
    if ($('tm-pause')) $('tm-pause').addEventListener('click', () => {
      if (w.timerEndsAt) {
        w.timerRemainingSec = Math.max(0, Math.round((new Date(w.timerEndsAt).getTime() - Date.now()) / 1000));
      }
      w.timerEndsAt = null;
      autoSaveLayout();
      drawWidgetSettingsPanel();
    });
    if ($('tm-resume')) $('tm-resume').addEventListener('click', () => {
      const remaining = typeof w.timerRemainingSec === 'number' ? w.timerRemainingSec : (w.timerMinutes || 5) * 60;
      w.timerEndsAt = new Date(Date.now() + remaining * 1000).toISOString();
      w.timerRemainingSec = null;
      autoSaveLayout();
      drawWidgetSettingsPanel();
    });
    if ($('tm-reset')) $('tm-reset').addEventListener('click', () => {
      w.timerEndsAt = null;
      w.timerRemainingSec = null;
      autoSaveLayout();
      drawWidgetSettingsPanel();
    });
}

// A copy of a Layout Switcher for another display. Its buttons are the original's, except that it no longer offers the display it sits on (a button to where you already are is
// pointless) and it DOES offer the display the original was on, so a switch is never a one-way street (Markus, Dec 2026: "the copy should lead back").
function switcherCopyFor(w, targetSlug, fromSlug) {
  const copy = JSON.parse(JSON.stringify(w));                 // a real deep copy: editing the copy's buttons or schedule must never change the original
  copy.id = 'w_' + Math.random().toString(36).slice(2, 10);
  const raw = Array.isArray(copy.switcherTargets) ? copy.switcherTargets : (Array.isArray(copy.switcherPresetIds) ? copy.switcherPresetIds : []);
  const targets = raw.map((t) => {
    if (typeof t === 'number' || (typeof t === 'string' && /^\d+$/.test(t))) return { type: 'saved', id: Number(t) };
    if (t && t.type === 'saved' && Number.isInteger(Number(t.id))) return { type: 'saved', id: Number(t.id) };
    if (t && t.type === 'display' && typeof t.id === 'string' && t.id) return { type: 'display', id: t.id };
    return null;
  }).filter(Boolean).filter((t) => !(t.type === 'display' && t.id === targetSlug));
  if (fromSlug && fromSlug !== targetSlug && !targets.some((t) => t.type === 'display' && t.id === fromSlug)) targets.push({ type: 'display', id: fromSlug });
  copy.switcherTargets = targets;
  delete copy.switcherPresetIds;
  return copy;
}
// Puts such a copy on each of the displays this switcher leads to (both orientations), unless that display already has a Layout Switcher there.
// io = { fetchLayout(slug, orientation) -> { widgets }, saveLayout(slug, orientation, widgets) }. Returns { added: [slug], skipped: [slug] }.
async function copySwitcherToDestinations(w, fromSlug, io) {
  const raw = Array.isArray(w.switcherTargets) ? w.switcherTargets : [];
  const slugs = [...new Set(raw.filter((t) => t && t.type === 'display' && t.id && t.id !== fromSlug).map((t) => t.id))];
  const out = { added: [], skipped: [] };
  for (const slug of slugs) {
    let did = false, had = false;
    for (const orientation of ['landscape', 'portrait']) {
      const existing = await io.fetchLayout(slug, orientation);
      const widgets = Array.isArray(existing && existing.widgets) ? existing.widgets : [];
      if (widgets.some((x) => x && x.type === 'layoutswitcher')) { had = true; continue; }
      widgets.push(switcherCopyFor(w, slug, fromSlug));
      await io.saveLayout(slug, orientation, widgets);
      did = true;
    }
    (did ? out.added : out.skipped).push(slug);
    void had;
  }
  return out;
}

function drawWidgetSettingsPanel_Wire_layoutswitcher(_c) {
  const { w } = _c;
    if ($('ls-font-range')) $('ls-font-range').addEventListener('input', (e) => {
      w.switcherFontPx = parseInt(e.target.value);
      $('ls-font-val').textContent = w.switcherFontPx + 'px';
    });
    // Same shape as display.html's own normalizeSwitcherTargets()/
    // switcherTargetKey() — duplicated here rather than shared, matching
    // this codebase's established convention for client-side logic that
    // needs to exist in both the app and the display (different runtime
    // contexts, no shared module between them). Reads either the new
    // switcherTargets field or the legacy switcherPresetIds (bare numbers,
    // always meant a saved_layout id, from before live displays could be a
    // target) so a widget saved before this expansion still shows its
    // existing selections correctly.
    const normTargets = (raw) => (Array.isArray(raw) ? raw : []).map(t => {
      if (typeof t === 'number' || (typeof t === 'string' && /^\d+$/.test(t))) return { type: 'saved', id: Number(t) };
      if (t && t.type === 'saved' && Number.isInteger(Number(t.id))) return { type: 'saved', id: Number(t.id) };
      if (t && t.type === 'display' && typeof t.id === 'string' && t.id) return { type: 'display', id: t.id };
      return null;
    }).filter(Boolean);
    const targetKey = (t) => `${t.type}:${t.id}`;
    const currentTargets = () => new Map(normTargets(w.switcherTargets || w.switcherPresetIds).map(t => [targetKey(t), t]));
    // The lists of live displays and saved layouts arrive a moment after the panel opens; until they do, a button is named by its id.
    let lsDisplays = [], lsPresets = [];
    const targetName = (t) => {
      if (t.type === 'display') { const d = lsDisplays.find((x) => x.slug === t.id); return d ? d.name : t.id; }
      const p = lsPresets.find((x) => x.id === t.id);
      return p ? p.name : 'Layout #' + t.id;
    };
    // one text box per button, named after what it switches to; an emptied box removes the custom name (and the whole field once none is left).
    // force=false (a list just loaded) leaves the boxes alone while one is being typed in.
    const renderNameRows = (force = true) => {
      const host = $('ls-name-list');
      if (!host) return;
      if (!force && host.contains(document.activeElement) && document.activeElement.classList.contains('ls-name-input')) return;
      const list = [...currentTargets().values()];
      if (!list.length) { host.innerHTML = `<div style="font-size:12px;color:var(--muted)">Choose layouts or displays above first.</div>`; return; }
      const names = (w.switcherNames && typeof w.switcherNames === 'object') ? w.switcherNames : {};
      host.innerHTML = list.map(t => `<div><div style="font-size:11px;color:var(--muted);margin-bottom:3px">${escapeHtml(targetName(t))}</div><input class="form-input ls-name-input" data-key="${escapeHtml(targetKey(t))}" maxlength="40" value="${escapeHtml(String(names[targetKey(t)] || ''))}" placeholder="${escapeHtml(targetName(t))}" aria-label="Button name for ${escapeHtml(targetName(t))}"></div>`).join('');
      host.querySelectorAll('.ls-name-input').forEach(inp => inp.addEventListener('input', () => {
        const v = inp.value.trim().slice(0, 40);
        const next = Object.assign({}, (w.switcherNames && typeof w.switcherNames === 'object') ? w.switcherNames : {});
        if (v) next[inp.dataset.key] = v; else delete next[inp.dataset.key];
        if (Object.keys(next).length) w.switcherNames = next; else delete w.switcherNames;
      }));
    };
    let renderScheduleRules = () => {};                                         // replaced once the schedule list is built, below
    const toggleTarget = (target, checked) => {
      const map = currentTargets();
      if (checked) map.set(targetKey(target), target); else map.delete(targetKey(target));
      w.switcherTargets = [...map.values()];
      delete w.switcherPresetIds; // fully migrated to the new field the moment this widget's selection is touched at all
      // The name boxes follow the checked buttons at once, and so do the schedule rules' own target dropdowns, which are filtered to only the
      // targets checked here (without this, toggling a checkbox wouldn't update what the schedule offers until some unrelated schedule edit
      // happened to re-render it).
      renderNameRows();
      renderScheduleRules();
    };
    renderNameRows();
    (async () => {
      const assigned = currentTargets();

      const displayListEl = $('ls-display-list');
      if (displayListEl) {
        let displays = [];
        try { displays = await getDisplaysList(true); } catch {}
        lsDisplays = Array.isArray(displays) ? displays : [];
        renderNameRows(false);
        const others = (displays || []).filter(d => d.slug !== currentDisplaySlug);
        if (!others.length) {
          displayListEl.innerHTML = `<div style="font-size:12px;color:var(--muted)">No other displays yet.</div>`;
        } else {
          displayListEl.innerHTML = others.map(d => `
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
              <input type="checkbox" class="ls-display-cb" data-id="${d.slug}" ${assigned.has(`display:${d.slug}`) ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent)">
              ${escapeHtml(d.name)}
            </label>
          `).join('');
          displayListEl.querySelectorAll('.ls-display-cb').forEach(cb => {
            cb.addEventListener('change', () => toggleTarget({ type: 'display', id: cb.dataset.id }, cb.checked));
          });
        }
      }

      let presets = [];
      try { presets = await apiFetch('/api/saved-layouts'); } catch {}
      lsPresets = Array.isArray(presets) ? presets : [];
      renderNameRows(false);
      const listEl = $('ls-preset-list');
      if (listEl) {
        if (!Array.isArray(presets) || !presets.length) {
          listEl.innerHTML = `<div style="font-size:12px;color:var(--muted)">No templates yet. Save one in the layout editor first.</div>`;
        } else {
          listEl.innerHTML = presets.map(p => `
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
              <input type="checkbox" class="ls-preset-cb" data-id="${p.id}" ${assigned.has(`saved:${p.id}`) ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent)">
              ${escapeHtml(p.name)}
            </label>
          `).join('');
          listEl.querySelectorAll('.ls-preset-cb').forEach(cb => {
            cb.addEventListener('change', () => toggleTarget({ type: 'saved', id: Number(cb.dataset.id) }, cb.checked));
          });
        }
      }

      // Copy-to-another-layout target list — every OTHER display profile
      // (copying onto the one already showing this widget wouldn't do
      // anything useful, so it's excluded). Reuses the same "displays"
      // fetch as the Live Displays checklist above rather than fetching
      // twice.
      const targetEl = $('ls-copy-target');
      if (targetEl) {
        let displays = [];
        try { displays = await getDisplaysList(true); } catch {}
        const others = (displays || []).filter(d => d.slug !== currentDisplaySlug);
        targetEl.innerHTML = others.length
          ? others.map(d => `<option value="${d.slug}">${escapeHtml(d.name)}</option>`).join('')
          : `<option value="">No other layouts yet</option>`;
      }

      // Schedule rules — reuses the same displays/presets already fetched
      // above for the checklists, rather than a third fetch. Each rule is
      // {time, daysOfWeek, target}; the target here is single-select (a
      // dropdown, not a checklist) since a rule only ever switches to ONE
      // place, unlike the buttons above which offer several as options.
      let scheduleDisplays = [], schedulePresets = [];
      try { scheduleDisplays = await getDisplaysList(); } catch {}
      try { schedulePresets = await apiFetch('/api/saved-layouts'); } catch {}
      const dayNames = ['S','M','T','W','T','F','S'];
      const targetOptionsHtml = (selected) => {
        const selKey = selected ? `${selected.type}:${selected.id}` : '';
        // Restricted to only the targets currently checked in the "Live
        // Displays"/"Saved Templates" checklists above — by explicit
        // request. See display.html's identical fix for the full
        // reasoning, including why the currently-selected target is
        // always included even if it's since been unchecked.
        const checkedKeys = new Set(normTargets(w.switcherTargets || w.switcherPresetIds).map(t => `${t.type}:${t.id}`));
        // Also always includes the current display being edited
        // (currentDisplaySlug) — see display.html's identical fix for the
        // full reasoning: it's deliberately excluded from the switcher's
        // own checklist above (a manual button switching to where you
        // already are is pointless), so it was never checkable and
        // therefore never survived the restriction above either. A
        // rotation should still be able to cycle back to this display's
        // own native content.
        const dispOpts = (scheduleDisplays || []).filter(d => checkedKeys.has(`display:${d.slug}`) || selKey === `display:${d.slug}` || d.slug === currentDisplaySlug)
          .map(d => `<option value="display:${d.slug}" ${selKey === `display:${d.slug}` ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('');
        const presetOpts = (Array.isArray(schedulePresets) ? schedulePresets : []).filter(p => checkedKeys.has(`saved:${p.id}`) || selKey === `saved:${p.id}`)
          .map(p => `<option value="saved:${p.id}" ${selKey === `saved:${p.id}` ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
        return `<optgroup label="Live Displays">${dispOpts}</optgroup><optgroup label="Saved Templates">${presetOpts}</optgroup>`;
      };
      const targetLabel = (t) => {
        if (!t) return '(unknown)';
        if (t.type === 'display') {
          const d = (scheduleDisplays || []).find(d => d.slug === t.id);
          return d ? d.name : t.id;
        }
        const p = (Array.isArray(schedulePresets) ? schedulePresets : []).find(p => p.id === t.id);
        return p ? p.name : `Template #${t.id}`;
      };
      renderScheduleRules = () => {
        const listEl = $('ls-schedule-list');
        if (!listEl) return;
        const rules = Array.isArray(w.switcherSchedule) ? w.switcherSchedule : [];
        if (!rules.length) {
          listEl.innerHTML = `<div style="font-size:12px;color:var(--muted)">No scheduled switches yet.</div>`;
          return;
        }
        const conflicted = scheduleConflictIndices(rules);
        listEl.innerHTML = rules.map((rule, idx) => {
          const mode = rule.mode === 'interval' ? 'interval' : rule.mode === 'rotation' ? 'rotation' : 'time';
          const intervalInputsHtml = `
               <input type="number" class="form-input ls-rule-interval-value" min="1" value="${rule.intervalValue || 30}" style="width:64px;flex-shrink:0">
               <select class="form-input ls-rule-interval-unit" style="width:96px;flex-shrink:0">
                 <option value="seconds"${rule.intervalUnit === 'seconds' ? ' selected' : ''}>Seconds</option>
                 <option value="minutes"${(rule.intervalUnit || 'minutes') === 'minutes' ? ' selected' : ''}>Minutes</option>
                 <option value="hours"${rule.intervalUnit === 'hours' ? ' selected' : ''}>Hours</option>
               </select>`;
          const timingRowHtml = mode === 'rotation'
            ? `<div class="ls-rule-timing-row" style="display:flex;gap:8px;align-items:center">
                 ${intervalInputsHtml}
                 <span style="font-size:11px;color:var(--muted)">per display</span>
               </div>
               <div class="ls-rotation-targets" data-hold="ls-${idx}" style="margin-top:8px;display:flex;flex-direction:column;gap:6px">
                 ${(Array.isArray(rule.targets) ? rule.targets : []).map((t, tIdx) => `
                   <div class="ls-rotation-target-row fls-row" data-tidx="${tIdx}" data-i="${tIdx}" style="display:flex;gap:6px;align-items:center;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                     <span style="flex:1;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(targetLabel(t))}</span>
                     ${holdGripHtml()}
                     <button type="button" class="ls-rot-remove-target" aria-label="Remove" ${rule.targets.length <= 2 ? 'disabled' : ''} style="background:none;border:none;color:var(--muted);font-size:16px;padding:2px 6px;flex-shrink:0">✕</button>
                   </div>
                 `).join('')}
                 <select class="form-input ls-rot-add-target" style="margin-top:2px">
                   <option value="">+ Add a display or template…</option>
                   ${targetOptionsHtml(null)}
                 </select>
               </div>`
            : `<div class="ls-rule-timing-row" style="display:flex;gap:8px;align-items:center">
                 ${mode === 'interval' ? intervalInputsHtml : `<input type="time" class="form-input ls-rule-time" value="${rule.time || '08:00'}" style="width:110px;flex-shrink:0">`}
                 <select class="form-input ls-rule-target" style="flex:1">${targetOptionsHtml(rule.target)}</select>
               </div>`;
          const enabled = rule.enabled !== false;
          const hasConflict = conflicted.has(idx);
          return `
          <div class="ls-schedule-rule" data-idx="${idx}" style="border:1px solid ${hasConflict ? '#ffb020' : 'var(--border)'};border-radius:10px;padding:10px;opacity:${enabled ? '1' : '0.55'}">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text);flex:1;cursor:pointer">
                <input type="checkbox" class="ls-rule-enabled" ${enabled ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent)">
                Enabled
              </label>
              <button type="button" class="ls-rule-remove" aria-label="Remove" style="background:none;border:none;color:var(--muted);font-size:18px;padding:4px 8px;flex-shrink:0">✕</button>
            </div>
            ${hasConflict ? `<div style="font-size:11px;color:#ffb020;background:rgba(255,176,32,0.12);border-radius:6px;padding:6px 8px;margin-bottom:10px">${phqIco('warn')} Same time and day as another rule below — whichever fires last will win.</div>` : ''}
            <div style="display:flex;gap:6px;margin-bottom:8px">
              <button type="button" class="ls-rule-mode-btn${mode === 'time' ? ' active' : ''}" data-mode="time"
                style="flex:1;padding:7px 0;border-radius:6px;border:1px solid var(--border);font-size:11px;font-weight:600;
                  background:${mode === 'time' ? 'rgba(74,144,217,0.3)' : 'var(--card)'};color:${mode === 'time' ? '#fff' : 'var(--muted)'}">At a time</button>
              <button type="button" class="ls-rule-mode-btn${mode === 'rotation' ? ' active' : ''}" data-mode="rotation"
                style="flex:1;padding:7px 0;border-radius:6px;border:1px solid var(--border);font-size:11px;font-weight:600;
                  background:${mode === 'rotation' ? 'rgba(74,144,217,0.3)' : 'var(--card)'};color:${mode === 'rotation' ? '#fff' : 'var(--muted)'}">Rotate</button>
            </div>
            ${timingRowHtml}
            <div style="display:flex;gap:4px;margin-top:8px">
              ${dayNames.map((d, i) => `<button type="button" class="ls-rule-dow-btn${(rule.daysOfWeek || []).includes(i) ? ' active' : ''}" data-dow="${i}"
                style="flex:1;padding:7px 0;border-radius:6px;border:1px solid var(--border);font-size:11px;font-weight:700;
                  background:${(rule.daysOfWeek || []).includes(i) ? 'rgba(74,144,217,0.3)' : 'var(--card)'};
                  color:${(rule.daysOfWeek || []).includes(i) ? '#fff' : 'var(--muted)'}">${d}</button>`).join('')}
            </div>
          </div>
        `;
        }).join('');
        listEl.querySelectorAll('.ls-schedule-rule').forEach(rowEl => {
          const idx = Number(rowEl.dataset.idx);
          const enabledCheckbox = rowEl.querySelector('.ls-rule-enabled');
          if (enabledCheckbox) enabledCheckbox.addEventListener('change', (e) => {
            w.switcherSchedule[idx].enabled = e.target.checked;
            renderScheduleRules();
          });
          rowEl.querySelectorAll('.ls-rule-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
              const newMode = btn.dataset.mode;
              const current = w.switcherSchedule[idx].mode || 'time';
              if (current === newMode) return;
              w.switcherSchedule[idx].mode = newMode;
              // Seed sensible defaults the first time a rule switches INTO
              // a mode it's never used before, rather than leaving fields
              // from another mode lying around unused (harmless, but
              // confusing to find later) or leaving new fields undefined
              // (which the timing inputs above already fall back to
              // reasonable defaults for anyway — this just makes the
              // underlying data match what's shown rather than relying on
              // display-time fallbacks alone).
              if ((newMode === 'interval' || newMode === 'rotation') && !w.switcherSchedule[idx].intervalValue) {
                w.switcherSchedule[idx].intervalValue = 30;
                w.switcherSchedule[idx].intervalUnit = 'minutes';
              }
              if (newMode === 'time' && !w.switcherSchedule[idx].time) {
                w.switcherSchedule[idx].time = '08:00';
              }
              if (newMode === 'rotation' && !Array.isArray(w.switcherSchedule[idx].targets)) {
                // Carry the single target forward as rotation's first entry
                // when switching FROM a single-target mode — better than
                // starting from an empty list every time, since it's
                // usually the display someone was already about to pick
                // for the rule anyway.
                w.switcherSchedule[idx].targets = w.switcherSchedule[idx].target ? [w.switcherSchedule[idx].target] : [];
              }
              // The missing symmetric case — see display.html's identical
              // fix for the full reasoning (a real report, not a
              // hypothetical, though this surface doesn't auto-save so
              // isn't exposed to that specific race): leaving rotation mode
              // never set target (singular), which time/interval modes
              // require — without this, the rule would silently carry no
              // target at all and never fire, even once "Save Layout" runs.
              if (newMode !== 'rotation' && !w.switcherSchedule[idx].target && Array.isArray(w.switcherSchedule[idx].targets) && w.switcherSchedule[idx].targets.length) {
                w.switcherSchedule[idx].target = w.switcherSchedule[idx].targets[0];
              }
              renderScheduleRules();
            });
          });
          const timeInput = rowEl.querySelector('.ls-rule-time');
          if (timeInput) timeInput.addEventListener('change', (e) => {
            w.switcherSchedule[idx].time = e.target.value;
          });
          const intervalValueInput = rowEl.querySelector('.ls-rule-interval-value');
          if (intervalValueInput) intervalValueInput.addEventListener('change', (e) => {
            w.switcherSchedule[idx].intervalValue = Number(e.target.value) || 1;
          });
          const intervalUnitSelect = rowEl.querySelector('.ls-rule-interval-unit');
          if (intervalUnitSelect) intervalUnitSelect.addEventListener('change', (e) => {
            w.switcherSchedule[idx].intervalUnit = e.target.value;
          });
          const targetSelect = rowEl.querySelector('.ls-rule-target');
          if (targetSelect) targetSelect.addEventListener('change', (e) => {
            const [type, id] = e.target.value.split(/:(.+)/); // split on first ':' only — a display slug could itself contain one
            w.switcherSchedule[idx].target = { type, id: type === 'saved' ? Number(id) : id };
          });
          const addTargetSelect = rowEl.querySelector('.ls-rot-add-target');
          if (addTargetSelect) addTargetSelect.addEventListener('change', (e) => {
            if (!e.target.value) return;
            const [type, id] = e.target.value.split(/:(.+)/);
            if (!Array.isArray(w.switcherSchedule[idx].targets)) w.switcherSchedule[idx].targets = [];
            w.switcherSchedule[idx].targets.push({ type, id: type === 'saved' ? Number(id) : id });
            renderScheduleRules();
          });
          const order = rowEl.querySelector('.ls-rotation-targets'), orderRows = () => [...order.querySelectorAll('.ls-rotation-target-row')];
          if (order) wireHoldDrag(order, { items: orderRows, drop: () => { holdOrder(orderRows(), w.switcherSchedule[idx].targets); renderScheduleRules(); } });
          rowEl.querySelectorAll('.ls-rotation-target-row').forEach(trEl => {
            const tIdx = Number(trEl.dataset.tidx);
            trEl.querySelector('.ls-rot-remove-target').addEventListener('click', () => {
              // Mirrors the disabled state on this same button above —
              // rotation has a hard minimum of 2 targets, so removing down
              // to 1 is never a state worth reaching at all.
              if (w.switcherSchedule[idx].targets.length <= 2) return;
              w.switcherSchedule[idx].targets.splice(tIdx, 1);
              renderScheduleRules();
            });
          });
          rowEl.querySelectorAll('.ls-rule-dow-btn').forEach(btn => {
            btn.addEventListener('click', () => {
              const dow = Number(btn.dataset.dow);
              const days = new Set(w.switcherSchedule[idx].daysOfWeek || []);
              if (days.has(dow)) days.delete(dow); else days.add(dow);
              w.switcherSchedule[idx].daysOfWeek = [...days];
              renderScheduleRules(); // re-render this one row's button states
            });
          });
          const removeBtn = rowEl.querySelector('.ls-rule-remove');
          if (removeBtn) removeBtn.addEventListener('click', () => {
            w.switcherSchedule.splice(idx, 1);
            renderScheduleRules();
          });
        });
      };
      if (!Array.isArray(w.switcherSchedule)) w.switcherSchedule = [];
      renderScheduleRules();
      if ($('ls-schedule-add-btn')) $('ls-schedule-add-btn').addEventListener('click', () => {
        // Prefers the first CHECKED switcher target — see display.html's
        // identical fix for the full reasoning.
        const checkedTargets = normTargets(w.switcherTargets || w.switcherPresetIds);
        const defaultTarget = checkedTargets[0] || ((scheduleDisplays && scheduleDisplays[0]) ? { type: 'display', id: scheduleDisplays[0].slug }
          : (schedulePresets && schedulePresets[0]) ? { type: 'saved', id: schedulePresets[0].id } : null);
        if (!defaultTarget) { showToast('Add a display or save a layout first.'); return; }
        w.switcherSchedule.push({ mode: 'time', time: '08:00', daysOfWeek: [1, 2, 3, 4, 5], target: defaultTarget });
        renderScheduleRules();
      });
    })();
    if ($('ls-copy-all-btn')) $('ls-copy-all-btn').addEventListener('click', async () => {
      const names = new Map(); try { (await getDisplaysList()).forEach((d) => names.set(d.slug, d.name)); } catch {}
      const raw = Array.isArray(w.switcherTargets) ? w.switcherTargets : [];
      const dests = [...new Set(raw.filter((t) => t && t.type === 'display' && t.id && t.id !== currentDisplaySlug).map((t) => t.id))];
      if (!dests.length) { showToast('Choose a live display for a button first.'); return; }
      const label = (s) => names.get(s) || s;
      const destNames = dests.map(label).join(', ');
      if (!await appConfirm(`Add a matching switcher, with a button back here, to: ${destNames}? A layout that already has a switcher is left alone.`)) return;
      try {
        const r = await copySwitcherToDestinations(w, currentDisplaySlug, {
          fetchLayout: (slug, o) => apiFetch('/api/layouts/' + o + '?display=' + encodeURIComponent(slug)),
          saveLayout: (slug, o, widgets) => apiFetch('/api/layouts/' + o + '?display=' + encodeURIComponent(slug), { method: 'PUT', body: JSON.stringify({ widgets }) }),
        });
        const addedNames = r.added.map(label).join(', '), skippedNames = r.skipped.map(label).join(', ');
        showToast(!r.added.length ? (r.skipped.length ? `Nothing added (already had one: ${skippedNames})` : 'Nothing added') : r.skipped.length ? `Added to ${addedNames} ✓ (already had one: ${skippedNames})` : `Added to ${addedNames} ✓`, 5000);
      } catch { showToast('❌ Could not copy — try again.'); }
    });
    if ($('ls-copy-btn')) $('ls-copy-btn').addEventListener('click', async () => {
      const target = $('ls-copy-target').value;
      if (!target) { showToast('No other layout to copy to yet.'); return; }
      const targetName = $('ls-copy-target').selectedOptions[0]?.textContent || target;
      // Historically included the raw target slug in parentheses here too,
      // as a diagnostic to isolate a "Copy" landing on the wrong display"
      // bug to the dropdown's own value/population rather than anything
      // after confirming — removed by explicit request once no longer
      // needed, along with every other leftover diagnostic from that era.
      if (!await appConfirm(`Copy this Layout Switcher onto "${targetName}"?`)) return;
      try {
        for (const orientation of ['landscape', 'portrait']) {
          const existing = await apiFetch(`/api/layouts/${orientation}?display=${encodeURIComponent(target)}`);
          const widgets = Array.isArray(existing?.widgets) ? existing.widgets : [];
          // A proper deep copy, not a shallow one — {...w} alone would leave
          // nested arrays (switcherTargets, switcherSchedule, and the target
          // objects inside each schedule rule) shared BY REFERENCE between
          // the original and the copy, so editing either one's targets or
          // schedule would silently mutate the other too. Confirmed as a
          // real, reproducible bug, not a theoretical one: removing a
          // target from the copy removed it from the original as well,
          // since they were never actually two separate objects underneath
          // the top level. JSON round-trip is safe here — widget objects
          // are plain, fully JSON-serializable data, nothing that would
          // break this (no functions, no circular references, no Date
          // objects or similar).
          const copy = switcherCopyFor(w, target, currentDisplaySlug);   // the same buttons, minus the target itself, plus one back to this display
          widgets.push(copy);
          await apiFetch(`/api/layouts/${orientation}?display=${encodeURIComponent(target)}`, {
            method: 'PUT', body: JSON.stringify({ widgets }),
          });
        }
        showToast(`Copied to ${targetName} (${target}) ✓`);
      } catch {
        showToast('❌ Could not copy — try again.');
      }
    });
}

function drawWidgetSettingsPanel_Wire_smarthomeDashboard(_c) {
  const { w } = _c;
    if ($('ha-dash-picker-btn')) {
      $('ha-dash-picker-btn').addEventListener('click', () => openEntityPickerMulti(w));
    }
    if ($('ha-dash-combo-add-btn')) {
      $('ha-dash-combo-add-btn').addEventListener('click', () => {
        if (!Array.isArray(w.haComboGroups)) w.haComboGroups = [];
        const combo = { id: 'combo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), name: 'New Group', entityIds: [], areaIds: [] };
        w.haComboGroups.push(combo);
        autoSaveLayout();
        openComboGroupPicker(w, combo);
      });
    }
    document.querySelectorAll('.ha-dash-combo-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const combo = w.haComboGroups.find(c => c.id === btn.dataset.id);
        if (combo) openComboGroupPicker(w, combo);
      });
    });
    document.querySelectorAll('.ha-dash-combo-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = w.haComboGroups.findIndex(c => c.id === btn.dataset.id);
        if (idx >= 0) {
          w.haComboGroups.splice(idx, 1);
          autoSaveLayout();
          drawWidgetSettingsPanel();
        }
      });
    });
    document.querySelectorAll('.ha-dash-room-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.index);
        if (w.haEntityIds[i]) { w.haEntityIds[i].room = e.target.value; autoSaveLayout(); }
      });
    });
    document.querySelectorAll('.ha-dash-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = parseInt(btn.dataset.index);
        if (i >= 0 && i < w.haEntityIds.length) {
          w.haEntityIds.splice(i, 1);
          autoSaveLayout();
          drawWidgetSettingsPanel(); // refresh so the list/indices and count all stay correct
        }
      });
    });
    document.querySelectorAll('.ha-dash-area-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = parseInt(btn.dataset.index);
        if (i >= 0 && i < w.haAreaIds.length) {
          w.haAreaIds.splice(i, 1);
          autoSaveLayout();
          drawWidgetSettingsPanel();
        }
      });
    });
    if ($('ha-dash-group-toggle')) {
      $('ha-dash-group-toggle').addEventListener('change', (e) => { w.haGroupByRoom = e.target.checked; autoSaveLayout(); });
    }
    if ($('ha-dash-view-select')) {
      $('ha-dash-view-select').addEventListener('change', (e) => { w.haDashView = e.target.value; autoSaveLayout(); });
    }
    if ($('ha-dash-title-input')) {
      $('ha-dash-title-input').addEventListener('input', (e) => { w.haDashTitle = e.target.value; });
    }
    if ($('ha-dash-font-range')) {
      $('ha-dash-font-range').addEventListener('input', (e) => {
        w.haDashFontPx = parseInt(e.target.value);
        $('ha-dash-font-val').textContent = w.haDashFontPx + 'px';
      });
    }
}

function drawWidgetSettingsPanel_Wire_groupcontrol(_c) {
  const { w } = _c;
    if ($('ha-group-picker-btn')) {
      $('ha-group-picker-btn').addEventListener('click', () => openGroupEntityPicker(w));
    }
    document.querySelectorAll('.ha-group-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = parseInt(btn.dataset.index);
        if (i >= 0 && i < w.gcEntityIds.length) {
          w.gcEntityIds.splice(i, 1);
          autoSaveLayout();
          drawWidgetSettingsPanel();
        }
      });
    });
    document.querySelectorAll('.ha-group-area-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = parseInt(btn.dataset.index);
        if (i >= 0 && i < w.gcAreaIds.length) {
          w.gcAreaIds.splice(i, 1);
          autoSaveLayout();
          drawWidgetSettingsPanel();
        }
      });
    });
    if ($('ha-group-title-input')) {
      $('ha-group-title-input').addEventListener('input', (e) => { w.gcTitle = e.target.value; });
    }
    if ($('ha-group-font-range')) {
      $('ha-group-font-range').addEventListener('input', (e) => {
        w.gcFontPx = parseInt(e.target.value);
        $('ha-group-font-val').textContent = w.gcFontPx + 'px';
      });
    }
}
