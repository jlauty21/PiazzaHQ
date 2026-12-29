// ── How the settings of the Home Assistant, camera, flight and layout-switcher widgets are drawn ── (their wiring is in 02-build-todo.js and 03-wire-minical.js)
const wsBtnField = (id, label, text, filled) => wsField(label, `<button type="button" id="${id}" class="form-input ws-choose${filled ? '' : ' empty'}">${text}</button>`);
const wsX = (cls, attrs) => `<button type="button" class="ws-x ${cls}" ${attrs} aria-label="Remove">✕</button>`;
const wsHaFirst = () => wsNote('Needs Home Assistant: Settings, Home Assistant.');
const wsPicked = (ents, areas) => (ents.length || areas.length ? [ents.length ? `<span>${ents.length === 1 ? '1 device' : `${ents.length} devices`}</span>` : '', areas.length ? `<span>${areas.length === 1 ? '1 room' : `${areas.length} rooms`}</span>` : ''].filter(Boolean).join(' + ') : 'Tap to choose…');
const wsAreaName = (id) => { const a = cachedHaAreas && cachedHaAreas.areas.find((x) => x.id === id); return escapeHtml(a ? a.name : id); };
const wsLine = (inner) => `<div class="ws-line">${inner}</div>`;

function drawWidgetSettingsPanel_Build_entitystatus({ w, _st }) {
  const name = w.haEntityId ? w.haLabel || w.haEntityId : '', color = /^#[0-9a-fA-F]{6}$/.test(w.haLabelColor || '') ? w.haLabelColor : '', px = w.haFontPx || 20;
  _st.typeSpecificHtml = wsGroup('', wsBtnField('ha-entity-picker-btn', 'Device or sensor', name ? escapeHtml(name) : 'Tap to choose…', !!name) + (w.haEntityId ? wsNote(escapeHtml(w.haEntityId)) : '')
      + wsText1('ha-label-input', 'Name on the widget', w.haLabel, "The device's own name") + wsSize('ha-font-range', px, 10, 90))
    + wsGroup('Show', wsSwitch('ha-show-unit', 'Unit', w.haShowUnit !== false) + wsSwitch('ha-show-since', 'How long it has been like this', w.haShowSince, { help: 'Such as "Open · 15 min. ago"' })
      + wsSwitch('ha-today', 'Change since midnight', w.haToday, { help: 'For a meter that only counts up, like energy or water' }) + wsSwitch('ha-show-sparkline', 'Graph', w.haShowSparkline !== false)
      + wsSeg('ha-graph-range', 'Graph Range', [['24h', '24 hours'], ['7d', '7 days'], ['30d', '30 days']], w.haGraphRange || '24h'))
    + wsMore('Unit, rounding and name color', wsText1('ha-unit-input', 'Custom Unit', w.haUnit, "Keep the sensor's own", ' maxlength="12"')
      + wsField('Multiply By', `<input class="form-input" type="number" step="any" id="ha-scale-input" value="${w.haScale ? escapeHtml(String(w.haScale)) : ''}" placeholder="1">`) + wsNote('For example, 0.001 turns watt-hours into kilowatt-hours.')
      + wsField('Decimals', `<input class="form-input" type="number" min="0" max="6" step="1" id="ha-decimals-input" value="${w.haDecimals === 0 || w.haDecimals ? escapeHtml(String(w.haDecimals)) : ''}" placeholder="Automatic">`)
      + wsField('Size of the name', `<input class="form-input" type="number" id="ha-label-px" min="6" max="200" step="1" value="${w.haLabelPx ? escapeHtml(String(w.haLabelPx)) : ''}" placeholder="Automatic">`)
      + wsField('Color of the name', `<div class="ws-color"><input type="color" id="ha-label-color" value="${color || '#8fb8ff'}"><span id="ha-label-color-state">${color || 'Automatic (the accent color)'}</span><button type="button" class="btn-mini" id="ha-label-color-reset">Automatic</button></div>`))
    + wsMore('Template wizard (optional)', wsNote('Write a Home Assistant template and the widget shows what Home Assistant makes of it, instead of the device above. The buttons below the box help you start. Put **double asterisks** around words to make them bold.')
      + `<div class="settings-row"><textarea class="form-input" id="ha-template-input" rows="5" spellcheck="false" autocapitalize="none" aria-label="Template" placeholder="{{ states('sensor.washer') | title }}">${escapeHtml(w.haTemplate || '')}</textarea><div id="ha-template-tools"></div></div>`
      + wsAlign('ha-align-select', 'Alignment', w.haAlign || 'center')
      + wsField('Graph under the text', `<div class="ws-find"><button type="button" id="ha-graph-entity-btn" class="form-input ws-choose${w.haGraphEntityId ? '' : ' empty'}">${w.haGraphEntityId ? escapeHtml(w.haGraphEntityId) : 'Tap to choose a sensor to graph…'}</button>${w.haGraphEntityId ? '<button type="button" id="ha-graph-entity-clear" class="btn">Remove</button>' : ''}</div>`), !!w.haTemplate)
    + wsHaFirst();
}

function drawWidgetSettingsPanel_Build_smarthomeDashboard({ w, _st }) {
  const ents = Array.isArray(w.haEntityIds) ? w.haEntityIds : [], areas = Array.isArray(w.haAreaIds) ? w.haAreaIds : [], combos = Array.isArray(w.haComboGroups) ? w.haComboGroups : [], px = w.haDashFontPx || 16;
  _st.typeSpecificHtml = wsGroup('', wsBtnField('ha-dash-picker-btn', 'Devices and rooms', wsPicked(ents, areas), ents.length + areas.length > 0)
      + (areas.length ? wsField('Rooms', `<div id="ha-dash-area-list">${areas.map((id, i) => wsLine(`<span>${wsAreaName(id)}</span>${wsX('ha-dash-area-remove-btn', `data-index="${i}"`)}`)).join('')}</div>`) + wsNote('A room always shows what is in it now.') : '')
      + (ents.length ? wsField('Devices, and the heading each goes under', `<div id="ha-dash-room-list">${ents.map((e, i) => wsLine(`<span>${escapeHtml(e.id)}</span><input class="form-input ha-dash-room-input" data-index="${i}" value="${escapeHtml(e.room || '')}" placeholder="Room (e.g. Kitchen)">${wsX('ha-dash-remove-btn', `data-index="${i}"`)}`)).join('')}</div>`) + wsSwitch('ha-dash-group-toggle', 'Group by Room', w.haGroupByRoom !== false) : ''))
    + wsGroup('', wsSelect('ha-dash-view-select', 'View', [['grid', 'Grid'], ['list', 'List'], ['icon', 'Icons only'], ['card', 'Cards'], ['tapcard', 'Cards that are the switch']], w.haDashView || 'grid') + wsSlider('ha-dash-font-range', 'Size', px, { min: 8, max: 56 }) + wsText1('ha-dash-title-input', 'Title', w.haDashTitle, 'e.g. Home'))
    + wsMore('One switch for several rooms', wsNote('For example, Upstairs: Bedroom, Bathroom and Office on one tile.')
      + `<div class="settings-row">${combos.length ? `<div id="ha-dash-combo-list">${combos.map((c) => { const n = (c.areaIds || []).length + (c.entityIds || []).length; return wsLine(`<button type="button" class="ha-dash-combo-edit-btn form-input ws-choose" data-id="${escapeHtml(c.id)}">${escapeHtml(c.name || 'Untitled')} (${n})</button>${wsX('ha-dash-combo-remove-btn', `data-id="${escapeHtml(c.id)}"`)}`); }).join('')}</div>` : ''}<button type="button" id="ha-dash-combo-add-btn" class="btn ws-wide">+ Add a switch</button></div>`, combos.length > 0)
    + wsHaFirst();
}

function drawWidgetSettingsPanel_Build_groupcontrol({ w, _st }) {
  const ents = Array.isArray(w.gcEntityIds) ? w.gcEntityIds : [], areas = Array.isArray(w.gcAreaIds) ? w.gcAreaIds : [];
  _st.typeSpecificHtml = wsGroup('', wsBtnField('ha-group-picker-btn', 'Devices and rooms', wsPicked(ents, areas), ents.length + areas.length > 0) + wsNote('One tap switches all of them. If any is on, they all go off.')
      + (areas.length ? wsField('Rooms', `<div id="ha-group-area-list">${areas.map((id, i) => wsLine(`<span>${wsAreaName(id)}</span>${wsX('ha-group-area-remove-btn', `data-index="${i}"`)}`)).join('')}</div>`) : '')
      + (ents.length ? wsField('Devices', `<div id="ha-group-list">${ents.map((id, i) => wsLine(`<span>${escapeHtml(id)}</span>${wsX('ha-group-remove-btn', `data-index="${i}"`)}`)).join('')}</div>`) : '')
      + wsText1('ha-group-title-input', 'Title', w.gcTitle, 'e.g. Upstairs') + wsSize('ha-group-font-range', w.gcFontPx || 20, 10, 60)) + wsHaFirst();
}

async function drawWidgetSettingsPanel_Build_camera({ w, _st }) {
  if (_appCamPanelWidgetId !== w.id) { _appCamForm.open = false; _appCamForm.editId = null; _appCamPanelWidgetId = w.id; }
  const cams = await wsList('/api/cameras'), f = _appCamForm, editing = f.editId != null ? cams.find((c) => String(c.id) === String(f.editId)) : null, ha = f.source === 'ha';
  _appCamList = cams;
  let form = '';
  if (f.open) {
    const ents = ha ? (await wsList('/api/ha/entities')).filter((e) => e.entity_id.startsWith('camera.')) : [];
    form = `<div class="ws-box">${wsText1('cam-f-name', 'Name', editing ? editing.name : '', 'Driveway')}
      ${wsSeg('cam-f-source', 'Source', [['url', 'Stream address'], ['ha', 'Home Assistant']], ha ? 'ha' : 'url')}
      ${wsRow('cam-f-url-row', !ha, wsField('Stream address', '<input class="form-input" id="cam-f-url" placeholder="rtsp://user:pass@192.168.1.9:554/stream1" value="" autocapitalize="none" spellcheck="false">') + (editing ? wsNote('Leave it empty to keep the saved one.') : '') + wsNote('RTSP, ONVIF or MJPEG, not a web page. A password in it stays on the server.')
        + wsSwitch('cam-f-hd-on', 'Sharper picture for full screen', !!(editing && editing.hd_set), { help: 'A second address, used when you tap the camera' })
        + wsRow('cam-f-hd-row', !!(editing && editing.hd_set), wsField('Full-screen address', '<input class="form-input" id="cam-f-url-hd" placeholder="rtsp://user:pass@192.168.1.9:554/stream0" value="" autocapitalize="none" spellcheck="false">') + (editing && editing.hd_set ? wsNote('Leave it empty to keep the saved one.') : '')))}
      ${wsRow('cam-f-ha-row', ha, wsSelect('cam-f-ha-entity', 'Camera', ents.length ? [['', '— choose —'], ...ents.map((e) => [escapeHtml(e.entity_id), escapeHtml(e.friendly_name)])] : [['', 'No cameras found. Is Home Assistant connected?']], editing && editing.kind === 'ha' ? editing.host_hint : ''))}
      <div id="cam-f-error" class="ws-note" style="display:none;color:#e5484d"></div>
      <div class="settings-row ws-btns"><button type="button" class="btn btn-primary" id="cam-f-save">${editing ? 'Save changes' : 'Add camera'}</button><button type="button" id="cam-f-cancel" class="btn">Cancel</button></div></div>`;
  }
  const stream = w.camStream || 'hold';
  _st.typeSpecificHtml = wsGroup('', (cams.length ? wsSelect('cam-select', 'Camera', [['', '— none —'], ...cams.map((c) => [String(c.id), escapeHtml(c.name) + (c.kind === 'ha' ? ' (HA)' : '')])], String(w.camId || '')) : f.open ? '' : wsNote('No cameras yet.'))
      + (cams.length && w.camId && !f.open ? '<div class="settings-row ws-btns"><button type="button" id="cam-edit-btn" class="btn">Edit</button><button type="button" id="cam-test-btn" class="btn">Test</button><button type="button" id="cam-del-btn" class="btn">Remove</button></div><p class="ws-note" id="cam-test-result"></p>' : '')
      + (f.open ? form : '<div class="settings-row"><button type="button" class="btn ws-wide" id="cam-add-btn">+ Add a camera</button></div>'))
    + wsGroup('', wsSeg('cam-fit', 'Fit', [['contain', 'Whole picture'], ['cover', 'Fill, edges cut off']], w.camFit === 'cover' ? 'cover' : 'contain') + wsSwitch('cam-show-title', 'Show title', w.camShowTitle !== false) + wsSwitch('cam-speaker', 'Show a speaker button', w.camSpeaker, { help: 'Turns the sound on and off for every screen' }))
    + (w.showWhen && w.showWhen.entityId ? wsGroup('While it is hidden', `<div id="cam-stream-row">${wsSelect('cam-stream', 'Video', [['hold', 'Starts when needed, then stays a few minutes'], ['event', 'Starts when needed (uses the least)'], ['ready', 'Always ready (appears at once)'], ['hours', 'Ready only at set hours']], stream)}
        ${stream === 'hold' ? wsField('Minutes to stay connected', `<input class="form-input" id="cam-hold-min" type="number" min="0" max="60" value="${w.camHoldMin != null ? w.camHoldMin : 5}">`) : ''}
        ${stream === 'hours' ? `<div class="ws-pair">${wsField('From', `<input class="form-input" id="cam-from" type="time" value="${escapeHtml(w.camFrom || '')}">`)}${wsField('To', `<input class="form-input" id="cam-to" type="time" value="${escapeHtml(w.camTo || '')}">`)}</div>` : ''}
        ${wsNote('Ready video appears at once, but uses the network all the time and can drain a battery doorbell. Otherwise it takes a few seconds to start.')}</div>`) : '')
    + wsNote('A Pi 4 or 5 handles one or two live cameras.');
}

async function drawWidgetSettingsPanel_Build_flightmap({ w, _st }) {
  const [s, people] = await Promise.all([apiFetch('/api/settings').catch(() => ({})), wsList('/api/profiles')]);
  const what = w.fmSubject || 'filter', f = w.fmFilter || {}, mode = f.mil ? 'mil' : f.type ? 'type' : f.squawk ? 'squawk' : f.airline ? 'airline' : f.radiusNm ? 'radius' : 'mil', near = mode === 'radius', air = mode === 'airline';
  const trail = Math.max(2, Math.min(360, Number(w.fmTrailMin) || 30)), radius = Math.max(20, Math.min(250, Number(f.radiusNm) || (air ? 250 : 150))), span = Math.max(400, Math.min(6000, Number(f.spanNm) || 2600)), placed = f.centerLat != null && f.centerLon != null && f.centerLat !== '';
  const lines = [['UAL', 'United'], ['DAL', 'Delta'], ['AAL', 'American'], ['SWA', 'Southwest'], ['JBU', 'JetBlue'], ['ASA', 'Alaska'], ['FFT', 'Frontier'], ['NKS', 'Spirit'], ['SKW', 'SkyWest'], ['FDX', 'FedEx'], ['UPS', 'UPS'], ['GTI', 'Atlas Air']];
  _st.typeSpecificHtml = wsGroup('', wsSeg('fm-subject', 'Show', [['filter', 'Many aircraft'], ['flight', 'One flight'], ['watch', 'My Flights']], what)
      + wsRow('fm-filter-block', what === 'filter', wsSelect('fm-filter-mode', 'Which aircraft', [['radius', 'Everything near home'], ['airline', 'An airline'], ['type', 'One type of aircraft'], ['mil', 'All military'], ['squawk', 'A squawk code']], mode)
        + wsRow('fm-type-row', mode === 'type', wsText1('fm-type', 'Type', f.type, 'e.g. B738, A320') + wsNote('Its ICAO code: a Boeing 737-800 is B738. Put commas between several.'))
        + wsRow('fm-airline-row', air, wsText1('fm-airline', 'Airline', f.airline, 'e.g. UAL, DAL, AAL', ' list="fm-airline-list"') + `<datalist id="fm-airline-list">${lines.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</datalist>` + wsNote('Its ICAO code: United is UAL. Put commas between several.'))
        + wsRow('fm-squawk-row', mode === 'squawk', wsText1('fm-squawk', 'Squawk code', f.squawk, 'e.g. 7700', ' maxlength="4" inputmode="numeric"'))
        + `<div id="fm-milonly-row" style="display:${mode === 'mil' || air ? 'none' : 'block'}">${wsSwitch('fm-milonly', 'Military only', f.milOnly)}</div>`
        + wsRow('fm-radius-row', near || air, wsSlider('fm-radius', 'Search radius', radius, { min: 20, max: 250, step: 10, text: radius + ' nm' }) + (s && s.weather_lat && s.weather_lon ? '' : wsNote('Set your place in Settings, Weather first.')))
        + wsRow('fm-center-row', !near, wsField('Center the map on', `<div class="ws-find"><input class="form-input" type="text" id="fm-cplace" placeholder="City, airport, or ZIP" value="${escapeHtml(f.centerLabel || '')}"><button type="button" class="btn btn-primary" id="fm-cgo">Set</button></div><div class="ws-btns"><button type="button" class="btn" id="fm-chome">Home</button><button type="button" class="btn" id="fm-cclear">Clear</button></div>`)
          + `<p class="ws-note" id="fm-cplace-hint">${placed ? escapeHtml(f.centerLabel || `${(+f.centerLat).toFixed(2)}, ${(+f.centerLon).toFixed(2)}`) : 'Empty shows a large part of the world.'}</p>`
          + wsRow('fm-span-row', !air, wsSlider('fm-span', 'Width of the map', span, { min: 400, max: 6000, step: 100, text: span + ' nm' }))))
      + wsRow('fm-flight-block', what === 'flight', wsSeg('fm-flight-kind', 'Find it by', [['callsign', 'Callsign'], ['reg', 'Tail #'], ['hex', 'ICAO hex']], w.fmFlightKind || 'callsign') + wsText1('fm-flight-value', 'Flight', w.fmFlightValue, 'e.g. DAL456') + wsNote('To follow a pilot, use the flight number of the day. The aircraft changes.'))
      + wsRow('fm-watch-block', what === 'watch', wsSelect('fm-watch-profile', 'Whose flights', [['', "Everyone's saved flights"], ...people.map((p) => [String(p.id), escapeHtml(p.name || 'Profile')])], String(w.fmWatchProfileId || '')) + wsNote('Add flights to a profile under My Flights. The ones of today show.')))
    + wsGroup('On the map', wsSwitch('fm-follow', 'Follow the aircraft', w.fmFollow, { help: 'Keeps the flight in the middle' }) + wsSwitch('fm-showdata', 'Info panel', w.fmShowData !== false) + wsSwitch('fm-labels', 'Callsigns', w.fmLabels !== false) + wsSwitch('fm-states', 'State and province lines', w.fmStates !== false)
      + wsSwitch('fm-showtrails', 'Trails', w.fmShowTrails !== false) + wsSlider('fm-trail', 'Trail length', trail, { min: 5, max: 360, step: 5, text: trail >= 60 ? (trail / 60).toFixed(trail % 60 ? 1 : 0) + ' h' : trail + ' min' }))
    + wsNote('Positions come from free community receivers. There are few over the oceans.');
}

function drawWidgetSettingsPanel_Build_layoutswitcher({ w, _st }) {
  _st.typeSpecificHtml = wsGroup('Buttons', wsField('Displays', `<div id="ls-display-list">${wsNote('Loading…')}</div>`) + wsNote('Shows what that display shows now, and changes along with it.')
      + wsField('Saved layouts', `<div id="ls-preset-list">${wsNote('Loading…')}</div>`) + wsNote('Always exactly as it was saved.')
      + wsField('Names on the buttons', `<div id="ls-name-list">${wsNote('Choose layouts or displays above first.')}</div>`)
      + wsSize('ls-font-range', w.switcherFontPx || 15, 10, 40))
    + wsMore('Switch at set times', '<div class="settings-row"><div id="ls-schedule-list"></div><button type="button" class="btn ws-wide" id="ls-schedule-add-btn">+ Add a scheduled switch</button></div>', Array.isArray(w.switcherSchedule) && w.switcherSchedule.length > 0)
    + wsMore('Copy to other layouts', wsNote('Puts the same buttons there, and one that leads back here, so nobody gets stuck.')
      + wsField('Copy to', '<div class="ws-find"><select class="form-input" id="ls-copy-target"><option value="">Loading layouts…</option></select><button type="button" class="btn btn-primary" id="ls-copy-btn">Copy</button></div>')
      + '<div class="settings-row"><button type="button" class="btn ws-wide" id="ls-copy-all-btn">Add one to every layout this leads to</button></div>');
}

Object.assign(WS_SMALL, {
  actions: [(w) => wsGroup('', wsField('Tablet', '<select class="form-input" id="act-tablet"><option value="">Loading…</option></select>') + wsNote("Shows that tablet's Actions tiles as buttons. Edit them in Screens, Tablet and phone pages. Tiles with a PIN or a lock stay on the tablet.")
      + wsText1('act-title', 'Title', w.actTitle, '(none)', ' maxlength="40"') + wsSlider('act-font', 'Text Size', w.actFontPx || 16, { min: 10, max: 48 })),
  (w) => {
    wsList('/api/tablet-actions').then((list) => { const sel = $('act-tablet'); if (sel) sel.innerHTML = '<option value="">Choose a tablet…</option>' + list.map((t) => `<option value="${escapeHtml(t.id)}"${t.id === w.actTablet ? ' selected' : ''}>${escapeHtml(t.name)}</option>`).join(''); });
    wsOn('act-tablet', 'change', (e) => { if (e.target.value) w.actTablet = e.target.value; else delete w.actTablet; });
    wsOn('act-title', 'input', (e) => { const v = e.target.value.trim(); if (v) w.actTitle = v; else delete w.actTitle; }); wsRange('act-font', (v) => { w.actFontPx = v; });
  }],
});
