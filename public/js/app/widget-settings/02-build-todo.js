function drawWidgetSettingsPanel_Build_countdown(_c) {
  const { w, _st } = _c;
  _st.typeSpecificHtml = wsGroup('', wsField('Counting down to', `<input class="form-input" id="cd-title" value="${escapeHtml(w.cdTitle || 'Countdown')}" placeholder="e.g. Disney Trip">`)
      + `<div class="ws-pair">${wsField('Date', `<input class="form-input" id="cd-date" type="date" value="${w.cdDate || ''}">`)}${wsField('Time (optional)', `<input class="form-input" id="cd-time" type="time" value="${w.cdTime || ''}">`)}</div>`
      + wsSwitch('cd-repeat', 'Repeats every year', w.cdRepeatYearly, { help: 'For birthdays and anniversaries' })
      + wsSwitch('cd-hide-past', 'Remove when the date has passed', w.cdHideWhenPast, { help: 'It leaves the screen the day after. It stays in the layout, ready for a new date.', disabled: w.cdRepeatYearly, rowId: 'cd-hide-row' }))
    + wsGroup('', wsSlider('cd-font-range', 'Text Size', w.cdFontPx || 22, { min: 8, max: 100 }));
}

function drawWidgetSettingsPanel_Build_timer(_c) {
  const { w, _st } = _c;
  const running = !!w.timerEndsAt, paused = !running && typeof w.timerRemainingSec === 'number' && w.timerRemainingSec > 0, busy = running || paused, min = w.timerMinutes || 5;
  const btn = (id, text, main) => `<button type="button" class="btn${main ? ' btn-primary' : ' ws-btn'}" id="${id}">${text}</button>`;
  _st.typeSpecificHtml = wsGroup('', wsField('Minutes', `<div class="ws-chips">${[5, 10, 15, 30, 60].map((n) => `<button type="button" data-tm-min="${n}" aria-pressed="${n === min}"${busy ? ' disabled' : ''}>${n}</button>`).join('')}
        <input class="form-input" id="tm-minutes" type="number" inputmode="numeric" min="1" max="240" step="1" value="${min}" aria-label="Minutes"${busy ? ' disabled' : ''}></div>`)
      + `<div class="settings-row ws-btns">${busy ? '' : btn('tm-start', phqIco('play') + ' Start', true)}${running ? btn('tm-pause', phqIco('pause') + ' Pause') : ''}${paused ? btn('tm-resume', phqIco('play') + ' Resume', true) : ''}${busy ? btn('tm-reset', '↺ Reset') : ''}</div>`
      + (busy ? wsNote('Reset the timer to change the minutes.') : ''))
    + wsGroup('', wsField('Title', `<input class="form-input" id="tm-title" value="${escapeHtml(w.timerTitle || 'Timer')}">`)
      + wsSlider('tm-font-range', 'Text Size', w.timerFontPx || 32, { min: 12, max: 110 })
      + wsSwitch('tm-buttons', 'Buttons on the wall', w.timerButtons !== false, { help: 'For touch screens' })
      + wsSwitch('tm-sound', 'Sound when the time is up', w.timerSound !== false));
}

function drawWidgetSettingsPanel_Wire_panelInnerHTML(_c) {
  const { panel, w, def, colorHtml, fontHtml, _st } = _c;
  const isCard = layoutIsCards() && cardEligible(w) && w.card;
  const tab = widgetPanelTab(!!(_st.typeSpecificHtml + _st.contentHtml).trim());
  const pane = (id, html) => `<div class="ws-pane" data-ws-pane="${id}"${id === tab ? '' : ' hidden'}>${html}</div>`;
  panel.innerHTML = `
    <div class="settings-card" style="margin-bottom:14px">
      <div class="ws-title">
        <span class="ws-title-ic" aria-hidden="true">${def.icon}</span>
        <span class="ws-title-name">${def.label}</span>
        <button type="button" class="ws-title-btn" id="widget-panel-expand-btn" title="Make 10% bigger" aria-label="Make 10% bigger">⤢</button>
        <button type="button" class="ws-title-btn" id="widget-panel-del-btn" title="Remove" aria-label="Remove">✕</button>
      </div>
      ${widgetPanelTabsHtml(tab, !!(_st.typeSpecificHtml + _st.contentHtml).trim())}
      ${pane('content', _st.typeSpecificHtml + _st.contentHtml)}
      ${pane('style', colorHtml + fontHtml)}
      ${pane('rules', (typeof rotationSectionHtml === 'function' ? rotationSectionHtml(w) : '') + (typeof conditionSectionHtml === 'function' ? conditionSectionHtml(w) : ''))}
      <div class="ws-pane" data-ws-pane="position"${tab === 'position' ? '' : ' hidden'}>
      ${isCard ? cardSettingsHtml(w, 'size') : ''}
      <div class="settings-row"${isCard ? ' style="display:none"' : ''}>
        <label style="display:flex;justify-content:space-between;align-items:center">
          <span>${phqIco('lock')} Lock Position ${infoBtn("Prevents accidentally dragging or resizing this widget on the canvas. A lock shows on the widget itself while locked — uncheck here to move it again.")}</span>
          <input type="checkbox" id="widget-lock-toggle" ${w.locked ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)">
        </label>
      </div>
      <div class="settings-row"${isCard ? ' style="display:none"' : ''}>
        <label>Fine-Tune Position ${infoBtn("A zoomed-in view centered on this widget — drag it here for finer control than dragging on the full canvas allows, especially on a small screen.")}</label>
        <div id="fine-tune-viewport" style="position:relative;overflow:hidden;border:1px solid var(--border);border-radius:10px;background:var(--card);max-height:280px">
          <div id="fine-tune-stage"></div>
        </div>
      </div>
      <div class="settings-row"${isCard ? ' style="display:none"' : ''}>
        <label>Layer Order <span style="color:var(--muted);font-weight:400">· ${getLayerPosition(w)}</span></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button class="icon-btn" id="layer-front-btn" style="width:100%;font-size:12px;gap:6px;display:flex;align-items:center;justify-content:center">${phqIco('front')} Bring to Front</button>
          <button class="icon-btn" id="layer-back-btn" style="width:100%;font-size:12px;gap:6px;display:flex;align-items:center;justify-content:center">${phqIco('back')} Send to Back</button>
          <button class="icon-btn" id="layer-up-btn" style="width:100%;font-size:12px;gap:6px;display:flex;align-items:center;justify-content:center">${phqIco('up')} Forward</button>
          <button class="icon-btn" id="layer-down-btn" style="width:100%;font-size:12px;gap:6px;display:flex;align-items:center;justify-content:center">${phqIco('down')} Backward</button>
        </div>
      </div>
      </div>
    </div>
  `;
  wireWidgetPanelTabs(w);
  wsDress(panel);
}

function drawWidgetSettingsPanel_Wire_clock(_c) {
  const { w } = _c;
    $('clock-look').addEventListener('change', (e) => {
      w.clockStyle = e.target.value === 'digital' ? 'digital' : 'analog';
      if (w.clockStyle === 'analog') w.analogStyle = e.target.value;
      rebuildCanvas();
      drawWidgetSettingsPanel();                                             // the time format only matters for a digital one
    });
    $('clock-font-range').addEventListener('input', (e) => {
      w.clockFontPx = parseInt(e.target.value);
      $('clock-font-val').textContent = w.clockFontPx + 'px';
    });
    if ($('clock-time-format')) $('clock-time-format').addEventListener('change', (e) => {
      w.clockTimeFormat = e.target.value; // 'default' | '12' | '24'
      $('clock-ampm-row').hidden = w.clockTimeFormat === '24';
    });
    if ($('clock-ampm-case')) {
      $('clock-ampm-case').addEventListener('change', (e) => {
        w.clockAmpmCase = e.target.value; // 'default' | 'lower' | 'upper'
      });
    }
}

function drawWidgetSettingsPanel_Wire_datetime(_c) {
  const { w } = _c;
    $('dt-style-select').addEventListener('change', (e) => {
      w.dtStyle = e.target.value;
    });
    if ($('dt-align-select')) $('dt-align-select').addEventListener('change', (e) => { w.dtAlign = e.target.value; });
    $('dt-font-range').addEventListener('input', (e) => {
      w.dtFontPx = parseInt(e.target.value);
      $('dt-font-val').textContent = w.dtFontPx + 'px';
    });
    // Same wiring shape for all six per-item size overrides — 0 clears the
    // override back to Auto (proportional), matching dtSizeOverrideRowHtml's
    // own 0-means-Auto convention above.
    [['dt-time-size', 'dtTimeSizePx'], ['dt-seconds-size', 'dtSecondsSizePx'],
     ['dt-ampm-size', 'dtAmpmSizePx'], ['dt-day-size', 'dtDaySizePx'],
     ['dt-date-size', 'dtDateSizePx'], ['dt-temp-size', 'dtTempSizePx']].forEach(([id, field]) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', (e) => {
        const v = parseInt(e.target.value);
        if (v) w[field] = v; else delete w[field];
        $(id + '-val').textContent = v ? v + 'px' : 'Auto';
      });
    });
    $('dt-show-seconds').addEventListener('change', (e) => { w.dtShowSeconds = e.target.checked; });
    $('dt-show-date').addEventListener('change', (e) => { w.dtShowDate = e.target.checked; });
    $('dt-show-temp').addEventListener('change', (e) => { w.dtShowTemp = e.target.checked; });
    $('dt-time-format').addEventListener('change', (e) => { w.dtTimeFormat = e.target.value; });
    if ($('dt-ampm-case-select')) $('dt-ampm-case-select').addEventListener('change', (e) => { w.dtAmpmCase = e.target.value; });
    if ($('dt-date-format-select')) $('dt-date-format-select').addEventListener('change', (e) => { w.dtDateFormat = e.target.value; });
}

function drawWidgetSettingsPanel_Wire_flightmap(_c) {
  const { w } = _c;
    const $$ = (id) => document.getElementById(id);
    const hide = (id, h) => { const e = $$(id); if (e) e.style.display = h ? 'none' : ''; };
    if ($$('fm-subject')) $$('fm-subject').addEventListener('change', (e) => {
      w.fmSubject = e.target.value;
      hide('fm-filter-block', w.fmSubject !== 'filter');
      hide('fm-flight-block', w.fmSubject !== 'flight');
      hide('fm-watch-block', w.fmSubject !== 'watch');
      if (w.fmSubject === 'flight' || w.fmSubject === 'watch') { w.fmFollow = true; if ($$('fm-follow')) $$('fm-follow').checked = true; }
      rebuildCanvas();
    });
    const fmCenter = () => {
      const f0 = w.fmFilter || {}, c = {};
      if (f0.centerLat != null && f0.centerLat !== '') c.centerLat = f0.centerLat;
      if (f0.centerLon != null && f0.centerLon !== '') c.centerLon = f0.centerLon;
      if (f0.centerLabel) c.centerLabel = f0.centerLabel;
      if (f0.spanNm) c.spanNm = f0.spanNm;
      if (f0.milOnly) c.milOnly = true;
      return c;
    };
    if ($$('fm-filter-mode')) $$('fm-filter-mode').addEventListener('change', (e) => {
      const m = e.target.value;
      if (m === 'radius') {
        const ex = fmCenter(); delete ex.centerLat; delete ex.centerLon; delete ex.spanNm;
        apiFetch('/api/settings').then(s => { w.fmFilter = { ...ex, radiusNm: Number(($$('fm-radius') || {}).value) || 150, lat: parseFloat(s.weather_lat), lon: parseFloat(s.weather_lon) }; rebuildCanvas(); }).catch(() => {});
      } else if (m === 'airline') {
        const ex = fmCenter();
        apiFetch('/api/settings').then(s => {
          w.fmFilter = { ...ex, airline: ($$('fm-airline') || {}).value || '', radiusNm: Number(($$('fm-radius') || {}).value) || 250,
            lat: (ex.centerLat != null ? ex.centerLat : parseFloat(s.weather_lat)), lon: (ex.centerLon != null ? ex.centerLon : parseFloat(s.weather_lon)) };
          delete w.fmFilter.milOnly; rebuildCanvas();
        }).catch(() => {});
      } else {
        w.fmFilter = { ...fmCenter() };
        if (m === 'mil') { w.fmFilter.mil = true; delete w.fmFilter.milOnly; }
        else if (m === 'type') w.fmFilter.type = ($$('fm-type') || {}).value || '';
        else if (m === 'squawk') w.fmFilter.squawk = ($$('fm-squawk') || {}).value || '';
      }
      hide('fm-type-row', m !== 'type'); hide('fm-squawk-row', m !== 'squawk'); hide('fm-airline-row', m !== 'airline');
      hide('fm-radius-row', m !== 'radius' && m !== 'airline'); hide('fm-center-row', m === 'radius'); hide('fm-span-row', m === 'airline');
      const mr = $$('fm-milonly-row'); if (mr) mr.style.display = (m === 'mil' || m === 'airline') ? 'none' : 'flex';
      rebuildCanvas();
    });
    if ($$('fm-airline')) $$('fm-airline').addEventListener('input', (e) => { w.fmFilter = { ...(w.fmFilter || {}), airline: e.target.value.toUpperCase() }; rebuildCanvas(); });
    if ($$('fm-milonly')) $$('fm-milonly').addEventListener('change', (e) => {
      w.fmFilter = { ...(w.fmFilter || {}) };
      if (e.target.checked) w.fmFilter.milOnly = true; else delete w.fmFilter.milOnly;
      rebuildCanvas();
    });
    if ($$('fm-type')) $$('fm-type').addEventListener('input', (e) => { w.fmFilter = { ...fmCenter(), type: e.target.value.toUpperCase() }; rebuildCanvas(); });
    if ($$('fm-squawk')) $$('fm-squawk').addEventListener('input', (e) => { w.fmFilter = { ...fmCenter(), squawk: e.target.value.replace(/\D/g, '').slice(0, 4) }; rebuildCanvas(); });
    const fmCHint = (t) => { if ($$('fm-cplace-hint')) $$('fm-cplace-hint').textContent = t; };
    const fmSetCenter = (lat, lon, label) => {
      const base = { ...(w.fmFilter || {}) }; delete base.centerLat; delete base.centerLon; delete base.centerLabel;
      const ok = lat !== '' && lon !== '' && Number.isFinite(+lat) && Number.isFinite(+lon);
      if (ok) { base.centerLat = +lat; base.centerLon = +lon; if (label) base.centerLabel = label; }
      fmCHint(ok ? ('' + (label || ((+lat).toFixed(2) + ', ' + (+lon).toFixed(2)))) : 'Type a place and press Set (or Enter). Blank = a fixed near-hemisphere view.');
      if (base.airline) {
        if (ok) { base.lat = +lat; base.lon = +lon; w.fmFilter = base; rebuildCanvas(); }
        else { apiFetch('/api/settings').then(s => { base.lat = parseFloat(s.weather_lat); base.lon = parseFloat(s.weather_lon); w.fmFilter = base; rebuildCanvas(); }).catch(() => { w.fmFilter = base; rebuildCanvas(); }); }
        return;
      }
      w.fmFilter = base; rebuildCanvas();
    };
    const cplace = $$('fm-cplace');
    const fmRunPlaceSearch = async () => {
      const q = (cplace.value || '').trim();
      if (q.length < 2) { fmSetCenter('', ''); return; }
      fmCHint('Searching…');
      try {
        const r = await apiFetch('/api/place-search?q=' + encodeURIComponent(q));
        if (r && r.lat != null && r.lon != null) { cplace.value = r.label || q; fmSetCenter(r.lat, r.lon, r.label || q); }
        else fmCHint((r && r.error) || 'Nothing found for that.');
      } catch { fmCHint('Search failed — try again.'); }
    };
    if ($$('fm-cgo')) $$('fm-cgo').addEventListener('click', fmRunPlaceSearch);
    if (cplace) cplace.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fmRunPlaceSearch(); } });
    if ($$('fm-chome')) $$('fm-chome').addEventListener('click', () => {
      apiFetch('/api/settings').then(s => { const la = parseFloat(s.weather_lat), lo = parseFloat(s.weather_lon); if (Number.isFinite(la) && Number.isFinite(lo)) { cplace.value = 'Home'; fmSetCenter(la, lo, 'Home'); } }).catch(() => {});
    });
    if ($$('fm-cclear')) $$('fm-cclear').addEventListener('click', () => { cplace.value = ''; fmSetCenter('', ''); });
    if ($$('fm-span')) $$('fm-span').addEventListener('input', (e) => { const v = Number(e.target.value); $$('fm-span-val').textContent = v + ' nm'; w.fmFilter = { ...(w.fmFilter || {}), spanNm: v }; rebuildCanvas(); });
    if ($$('fm-radius')) $$('fm-radius').addEventListener('input', (e) => {
      const val = Number(e.target.value); $$('fm-radius-val').textContent = val + ' nm';
      const cur = w.fmFilter || {};
      if (cur.centerLat != null && cur.centerLon != null) { w.fmFilter = { ...cur, radiusNm: val, lat: cur.centerLat, lon: cur.centerLon }; rebuildCanvas(); }
      else apiFetch('/api/settings').then(s => { w.fmFilter = { ...cur, radiusNm: val, lat: parseFloat(s.weather_lat), lon: parseFloat(s.weather_lon) }; rebuildCanvas(); }).catch(() => {});
    });
    if ($$('fm-flight-kind')) $$('fm-flight-kind').addEventListener('change', (e) => { w.fmFlightKind = e.target.value; rebuildCanvas(); });
    if ($$('fm-flight-value')) $$('fm-flight-value').addEventListener('input', (e) => { w.fmFlightValue = e.target.value.toUpperCase().trim(); rebuildCanvas(); });
    if ($$('fm-watch-profile')) $$('fm-watch-profile').addEventListener('change', (e) => { w.fmWatchProfileId = e.target.value || null; rebuildCanvas(); });
    if ($$('fm-follow')) $$('fm-follow').addEventListener('change', (e) => { w.fmFollow = e.target.checked; });
    if ($$('fm-showdata')) $$('fm-showdata').addEventListener('change', (e) => { w.fmShowData = e.target.checked; rebuildCanvas(); });
    if ($$('fm-showtrails')) $$('fm-showtrails').addEventListener('change', (e) => { w.fmShowTrails = e.target.checked; rebuildCanvas(); });
    if ($$('fm-labels')) $$('fm-labels').addEventListener('change', (e) => { w.fmLabels = e.target.checked; rebuildCanvas(); });
    if ($$('fm-states')) $$('fm-states').addEventListener('change', (e) => { w.fmStates = e.target.checked; rebuildCanvas(); });
    if ($$('fm-trail')) $$('fm-trail').addEventListener('input', (e) => { const m = parseInt(e.target.value, 10); w.fmTrailMin = m; $$('fm-trail-val').textContent = m >= 60 ? (m / 60).toFixed(m % 60 ? 1 : 0) + ' h' : m + ' min'; });
}

function drawWidgetSettingsPanel_Wire_camera(_c) {
  const { w } = _c;
    if ($('cam-select')) $('cam-select').addEventListener('change', (e) => {
      w.camId = e.target.value ? parseInt(e.target.value, 10) : null;
      rebuildCanvas(); drawWidgetSettingsPanel();
    });
    if ($('cam-fit')) $('cam-fit').addEventListener('change', (e) => { w.camFit = e.target.value; });
    if ($('cam-show-title')) $('cam-show-title').addEventListener('change', (e) => { w.camShowTitle = e.target.checked; });
    if ($('cam-speaker')) $('cam-speaker').addEventListener('change', (e) => { if (e.target.checked) w.camSpeaker = true; else delete w.camSpeaker; });
    if ($('cam-stream')) $('cam-stream').addEventListener('change', (e) => {
      snapshotLayout();
      if (e.target.value === 'hold') delete w.camStream; else w.camStream = e.target.value;
      autoSaveLayout(); drawWidgetSettingsPanel();
    });
    if ($('cam-hold-min')) $('cam-hold-min').addEventListener('change', (e) => { snapshotLayout(); w.camHoldMin = Math.max(0, Math.min(60, parseFloat(e.target.value) || 0)); autoSaveLayout(); });
    if ($('cam-from')) $('cam-from').addEventListener('change', (e) => { snapshotLayout(); w.camFrom = e.target.value; autoSaveLayout(); });
    if ($('cam-to')) $('cam-to').addEventListener('change', (e) => { snapshotLayout(); w.camTo = e.target.value; autoSaveLayout(); });
    if ($('cam-add-btn')) $('cam-add-btn').addEventListener('click', () => { _appCamForm = { open: true, editId: null, source: 'url' }; drawWidgetSettingsPanel(); });
    if ($('cam-edit-btn')) $('cam-edit-btn').addEventListener('click', () => {
      const cam = _appCamList.find(c => String(c.id) === String(w.camId));
      _appCamForm = { open: true, editId: w.camId, source: cam && cam.kind === 'ha' ? 'ha' : 'url' };
      drawWidgetSettingsPanel();
    });
    if ($('cam-del-btn')) $('cam-del-btn').addEventListener('click', async () => {
      if (!w.camId || !await appConfirm('Remove this camera? Any widget using it will go blank.')) return;
      try { await apiFetch(`/api/cameras/${w.camId}`, { method: 'DELETE' }); } catch {}
      w.camId = null; rebuildCanvas(); drawWidgetSettingsPanel();
    });
    if ($('cam-test-btn')) $('cam-test-btn').addEventListener('click', async () => {
      const out = $('cam-test-result');
      if (out) out.textContent = 'testing…';
      try {
        const r = await apiFetch(`/api/cameras/${w.camId}/test`);
        if (out) { phqCamTestText(out, r); out.style.color = r && r.ok ? '#30a46c' : '#e5484d'; }
      } catch { if (out) { out.textContent = '✗ could not test'; out.style.color = '#e5484d'; } }
    });
    if ($('cam-f-hd-on')) $('cam-f-hd-on').addEventListener('change', (e) => { wsShow('cam-f-hd-row', e.target.checked); });
    if ($('cam-f-source')) $('cam-f-source').addEventListener('change', (e) => { _appCamForm.source = e.target.value; drawWidgetSettingsPanel(); });
    if ($('cam-f-cancel')) $('cam-f-cancel').addEventListener('click', () => { _appCamForm = { open: false, editId: null, source: 'url' }; drawWidgetSettingsPanel(); });
    if ($('cam-f-save')) $('cam-f-save').addEventListener('click', async () => {
      const err = $('cam-f-error');
      const showErr = (m) => { if (err) { err.textContent = m; err.style.display = 'block'; } };
      const name = ($('cam-f-name').value || '').trim();
      if (!name) return showErr('Give the camera a name.');
      const kind = _appCamForm.source === 'ha' ? 'ha' : 'url';
      let url = '', urlHd;
      if (kind === 'ha') {
        url = $('cam-f-ha-entity').value;
        if (!url) return showErr('Pick a Home Assistant camera entity.');
        url = 'ha:' + url;
      } else {
        url = ($('cam-f-url').value || '').trim();
        if (!_appCamForm.editId && !url) return showErr('Enter the stream URL.');
        const saved = (_appCamList.find(c => String(c.id) === String(_appCamForm.editId)) || {}).hd_set;
        urlHd = $('cam-f-hd-on').checked ? ($('cam-f-url-hd').value || '').trim() : null;       // null = no full-screen address
        if (urlHd === '' && !saved) return showErr('Enter the full-screen address, or turn it off.');
      }
      const save = $('cam-f-save');
      save.disabled = true; save.textContent = 'Saving…';
      try {
        const body = { name, kind, url_hd: urlHd };
        if (url) body.url = url;
        let r;
        if (_appCamForm.editId) r = await apiFetch(`/api/cameras/${_appCamForm.editId}`, { method: 'PUT', body: JSON.stringify(body) });
        else r = await apiFetch('/api/cameras', { method: 'POST', body: JSON.stringify(body) });
        if (r && r.error) { save.disabled = false; save.textContent = _appCamForm.editId ? 'Save changes' : 'Add camera'; return showErr(r.error); }
        if (!_appCamForm.editId && r && r.id) w.camId = r.id;
        _appCamForm = { open: false, editId: null, source: 'url' };
        rebuildCanvas(); drawWidgetSettingsPanel();
      } catch {
        save.disabled = false; save.textContent = _appCamForm.editId ? 'Save changes' : 'Add camera';
        showErr('Could not save — try again.');
      }
    });
}

