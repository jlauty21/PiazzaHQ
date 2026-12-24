// ── Settings of the weather widgets: Weather, Current, Forecast, Hourly, Hourly + Daily ── (wiring: drawWidgetSettingsPanel_Wire_weather)
const wsUnits = (id, value) => wsSeg(id, 'Units', [['', 'Same as screen'], ['fahrenheit', '°F'], ['celsius', '°C']], value || '');
const wsAlign = (id, label, value) => wsSeg(id, label, [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], value || 'left');

// "Another place": a switch that opens a search. id = 'wx' or 'radar'; the wiring finds #<id>-loc-…
const wsPlace = (id, lat, lon, help, extra = '') => wsSwitch(`${id}-loc-override`, 'Another place', !!(lat && lon), { help })
  + `<div class="ws-sub" id="${id}-loc-override-fields" style="${lat && lon ? '' : 'display:none'}">
      ${wsField('ZIP / Postal code', `<div class="ws-find"><input class="form-input" id="${id}-loc-zip" placeholder="e.g. 90210 or SW1A 1AA"><button type="button" class="btn btn-primary" id="${id}-loc-lookup">Look up</button></div>`)}
      ${wsField('Or search by name', `<div class="ws-find"><input class="form-input" id="${id}-loc-place" placeholder="e.g. Denver, or Yellowstone National Park"><button type="button" class="btn btn-primary" id="${id}-loc-place-go">Search</button></div>`)}
      ${extra}<div class="ws-note" id="${id}-loc-status">${lat && lon ? `${escapeHtml(`${lat}, ${lon}`)}` : 'No location set yet.'}</div></div>`;

function drawWidgetSettingsPanel_Build_weather(_c) {
  const { w, _st } = _c, t = w.type, combo = t === 'weatherComboForecast', hourly = t === 'weatherHourly', now = t === 'weather' || t === 'weatherCurrent' || combo;
  const style = w.wxComboStyle || 'stacked', byHour = (w.wxHourlyStyle || 'hourly') === 'hourly';
  // the numbers the wall itself starts from (renderWeatherComboForecast and its neighbors)
  const days = w.wxForecastDays ?? (t === 'weatherCurrent' ? 0 : combo ? ({ stacked: 5, timeline: 4, columns: 5, tabs: 6 })[style] || 5 : 5);
  const hours = w.wxHours || (combo ? ({ stacked: 8, timeline: 6, columns: 5, tabs: 8 })[style] || 8 : 6), pct = Math.round((w.wxContentScale || 1) * 100);
  _st.typeSpecificHtml = wsGroup('', (t === 'weather' ? wsTiles('wx-layout-select', 'Layout', WS_WX_LAYOUTS, w.wxLayout === 'side' ? 'side' : 'stacked') : '')
      + (combo ? wsTiles('wx-combo-style-select', 'Layout', WS_WX_COMBO, style) : '')
      + (hourly ? wsSeg('wx-hourly-style', 'Style', [['hourly', 'By hour'], ['parts', 'Parts of the day']], byHour ? 'hourly' : 'parts') : '')
      + `<div id="wx-content-scale-row">${wsSlider('wx-content-scale', 'Size', pct, { min: 50, max: 250, step: 5, text: pct + '%', valId: 'wx-content-scale-val' })}</div>`
      + (hourly || combo ? `<div id="wx-hours-row" style="${hourly && !byHour ? 'display:none' : ''}">${wsSlider('wx-hours-range', 'Hours to Show', hours, { min: 2, max: 12, text: hours })}</div>` : '')
      + (hourly ? '' : wsSlider('wx-forecast-days-range', 'Forecast Days', days, { min: t === 'weatherCurrent' ? 0 : 1, max: 16, text: days === 0 ? 'Off' : days }))
      + wsUnits('wx-unit-select', w.wxUnit)
      + (combo ? wsAlign('wx-combo-align-select', 'Alignment', w.wxComboAlign) : ''))
    + wsGroup('Show', (t === 'weather' ? wsSwitch('wx-show-current', 'Current conditions', w.wxShowCurrent !== false) : '')
      + (combo ? wsSwitch('wx-combo-show-current', 'Current conditions', w.wxComboShowCurrent !== false) : '')
      + (now || hourly ? wsSwitch('wx-show-feels', 'Feels like', w.wxShowFeelsLike) : '')
      + (now ? wsSwitch('wx-show-humidity', 'Humidity', w.wxShowHumidity) + wsSwitch('wx-show-gust', 'Wind gusts', w.wxShowWindGust) + wsSwitch('wx-show-uv', 'UV index', w.wxShowUV) : '')
      + (hourly ? '' : wsSwitch('wx-show-sunrise', 'Sunrise and sunset', w.wxShowSunrise)))
    + wsGroup('Place', wsPlace('wx', w.wxLat, w.wxLon, 'Instead of the one in Settings, Weather. For a vacation home, say.',
        wsField('Name on the widget', `<input class="form-input" id="wx-loc-label" value="${escapeHtml(w.wxLabel || '')}" placeholder="e.g. Lake House">`))
      + wsSwitch('wx-show-location', 'Show the name of the place', w.wxShowLocation !== false))
    + wsMore('Name of the place', wsSlider('wx-location-font-range', 'Text Size', w.wxLocationFontPx || 14, { min: 8, max: 100 }) + wsAlign('wx-location-align-select', 'Alignment', w.wxLocationAlign));
}

function drawWidgetSettingsPanel_Wire_weather(_c) {
  const { w } = _c;
  wsOn('wx-content-scale', 'input', (e) => { w.wxContentScale = parseInt(e.target.value, 10) / 100; $('wx-content-scale-val').textContent = e.target.value + '%'; });
  wsRange('wx-forecast-days-range', (v) => { w.wxForecastDays = v; }, (v) => (v === 0 ? 'Off' : String(v)));
  wsRange('wx-hours-range', (v) => { w.wxHours = v; }, String);
  wsRange('wx-location-font-range', (v) => { w.wxLocationFontPx = v; });
  wsOn('wx-hourly-style', 'change', (e) => { w.wxHourlyStyle = e.target.value; $('wx-hours-row').style.display = e.target.value === 'hourly' ? '' : 'none'; });
  wsOn('wx-combo-style-select', 'change', (e) => { w.wxComboStyle = e.target.value; drawWidgetSettingsPanel(); });      // each layout starts from its own number of hours and days
  wsPicks(w, { 'wx-combo-align-select': 'wxComboAlign', 'wx-location-align-select': 'wxLocationAlign', 'wx-layout-select': 'wxLayout' });
  wsOn('wx-unit-select', 'change', (e) => { w.wxUnit = e.target.value || undefined; });      // '' = no choice of its own
  wsFlips(w, { 'wx-show-current': 'wxShowCurrent', 'wx-combo-show-current': 'wxComboShowCurrent', 'wx-show-location': 'wxShowLocation', 'wx-show-feels': 'wxShowFeelsLike', 'wx-show-humidity': 'wxShowHumidity', 'wx-show-gust': 'wxShowWindGust', 'wx-show-uv': 'wxShowUV', 'wx-show-sunrise': 'wxShowSunrise' });
  wsOn('wx-loc-label', 'input', (e) => { w.wxLabel = e.target.value; });
  wsWirePlace(w, 'wx', 'wxLat', 'wxLon', 'wxLabel');
}

// The search behind wsPlace(). A found place is saved right away: it comes from a button and an answer from the server, which the panel's own auto-save does not see.
function wsWirePlace(w, id, latKey, lonKey, labelKey) {
  const status = $(`${id}-loc-status`);
  if (!status) return;
  const set = (p) => {
    w[latKey] = String(p.lat); w[lonKey] = String(p.lon);
    if (labelKey && !w[labelKey] && p.label) { w[labelKey] = p.label; if ($(`${id}-loc-label`)) $(`${id}-loc-label`).value = p.label; }
    status.textContent = `${p.label || `${p.lat}, ${p.lon}`}`;
    autoSaveLayout();
    showToast('Location set ✓');
  };
  const search = async (path, busy, none, failed) => {
    status.textContent = busy;
    try {
      const r = await apiFetch(path);
      if (r && r.ambiguous && Array.isArray(r.candidates)) {
        status.textContent = 'That matched more than one place — which is yours?';
        r.candidates.forEach((c) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'ws-place'; b.textContent = '' + (c.label || c.display_name || '');
          b.addEventListener('click', () => set(c));
          status.appendChild(b);
        });
      } else if (r && r.lat != null && r.lon != null && r.lat !== '') set(r);
      else status.textContent = (r && r.error) || none;
    } catch { status.textContent = failed; }
  };
  const byZip = () => { const q = $(`${id}-loc-zip`).value.trim(); if (!q) { status.textContent = 'Enter a ZIP/postal code first.'; return; } search(`/api/geocode?save=0&zip=${encodeURIComponent(q)}`, 'Looking up…', 'Could not find that location.', 'Lookup failed — check your connection.'); };
  const byName = () => { const q = $(`${id}-loc-place`).value.trim(); if (q.length < 2) { status.textContent = 'Type at least 2 characters.'; return; } search(`/api/place-search?q=${encodeURIComponent(q)}`, 'Searching…', 'Nothing found for that.', 'Search failed — check your connection.'); };
  wsOn(`${id}-loc-lookup`, 'click', byZip); wsOn(`${id}-loc-place-go`, 'click', byName);
  [[`${id}-loc-zip`, byZip], [`${id}-loc-place`, byName]].forEach(([el, go]) => wsOn(el, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }));
  wsOn(`${id}-loc-override`, 'change', (e) => {
    $(`${id}-loc-override-fields`).style.display = e.target.checked ? '' : 'none';
    if (e.target.checked || w[latKey] === undefined) return;
    delete w[latKey]; delete w[lonKey]; if (labelKey) delete w[labelKey];      // back to the place in Settings, Weather
    status.textContent = 'No location set yet.';
    showToast('Using global weather location');
  });
}

// ── Radar, Moon Phase, Air Quality, Airport Weather ──
function drawWidgetSettingsPanel_Build_radar({ w, _st }) {
  _st.typeSpecificHtml = wsGroup('', wsSlider('radar-zoom-range', 'Zoom', w.radarZoom || 6, { min: 3, max: 8, text: w.radarZoom || 6 })
      + wsSlider('radar-opacity-range', 'Strength of the rain colors', w.radarOpacity ?? 80, { min: 10, max: 100, step: 5, text: (w.radarOpacity ?? 80) + '%' })
      + wsSwitch('radar-animate', 'Animate', w.radarAnimate, { help: 'Plays the last few pictures, about 10 minutes apart' })
      + `<div id="radar-frames-row"${w.radarAnimate ? '' : ' hidden'}>${wsSlider('radar-frames-range', 'Pictures to play', w.radarFrameCount || 6, { min: 2, max: 20, text: w.radarFrameCount || 6 })}${wsNote('About 13 reach back two hours. More adds a short forecast.')}</div>`
      + wsSwitch('radar-show-time', 'Show the time of the picture', w.radarShowTime !== false))
    + wsGroup('Place', wsPlace('radar', w.radarLat, w.radarLon, 'Instead of the one in Settings, Weather. For a vacation home, say.'))
    + wsGroup('', wsField('Title', `<input class="form-input" id="radar-title" value="${escapeHtml(w.radarTitle || 'Radar')}">`) + `<div id="radar-font-row">${wsSlider('radar-font-range', 'Text Size', w.radarFontPx || 16, { min: 8, max: 64 })}</div>`);
}
function drawWidgetSettingsPanel_Wire_radar({ w }) {
  wsOn('radar-title', 'input', (e) => { w.radarTitle = e.target.value; });
  wsRange('radar-zoom-range', (v) => { w.radarZoom = v; }, String); wsRange('radar-opacity-range', (v) => { w.radarOpacity = v; }, (v) => v + '%');
  wsRange('radar-frames-range', (v) => { w.radarFrameCount = v; }, String); wsRange('radar-font-range', (v) => { w.radarFontPx = v; });
  wsFlips(w, { 'radar-show-time': 'radarShowTime', 'radar-animate': 'radarAnimate' });
  wsOn('radar-animate', 'change', (e) => { $('radar-frames-row').hidden = !e.target.checked; });
  wsWirePlace(w, 'radar', 'radarLat', 'radarLon');
}
const wsAbout = (help) => `<button type="button" class="ws-link ws-about" onclick="showInfoPopup('${help}')">About this data ⓘ</button>`;
// Small ones: [what is drawn, what is wired]
const WS_SMALL = {
  moonphase: [(w) => wsGroup('', wsSlider('mp-font-range', 'Text Size', w.mpFontPx || 20, { min: 8, max: 80 }) + wsSwitch('mp-show-illum', 'How much is lit, in %', w.mpShowIllum !== false) + wsSwitch('mp-show-age', 'Day of the cycle', w.mpShowAge)),
    (w) => { wsRange('mp-font-range', (v) => { w.mpFontPx = v; }); wsFlips(w, { 'mp-show-illum': 'mpShowIllum', 'mp-show-age': 'mpShowAge' }); }],
  airquality: [(w) => wsGroup('', wsSlider('aq-font-range', 'Text Size', w.aqFontPx || 18, { min: 8, max: 72 }) + wsSwitch('aq-show-uv', 'UV index', w.aqShowUV !== false) + wsSwitch('aq-show-pollen', 'Pollen', w.aqShowPollen !== false) + wsAbout('aq-help')),
    (w) => { wsRange('aq-font-range', (v) => { w.aqFontPx = v; }); wsFlips(w, { 'aq-show-uv': 'aqShowUV', 'aq-show-pollen': 'aqShowPollen' }); }],
  metar: [(w) => wsGroup('', wsField('Airport (ICAO code)', `<input class="form-input" id="wx-icao" value="${escapeHtml(w.wxIcao || '')}" placeholder="e.g. KJFK" style="text-transform:uppercase" maxlength="4">`) + wsNote('The code with 4 letters: KJFK, not JFK. <a href="https://www.airnav.com/airports/" target="_blank" rel="noopener">Look one up</a>')
      + wsSwitch('wx-show-taf', 'Show forecast (TAF)', w.wxShowTaf !== false) + wsSlider('wx-font-range', 'Text Size', w.wxFontPx || 16, { min: 8, max: 64 }) + wsAbout('metar-help')),
    (w) => { wsOn('wx-icao', 'input', (e) => { w.wxIcao = e.target.value.trim().toUpperCase(); }); wsFlips(w, { 'wx-show-taf': 'wxShowTaf' }); wsRange('wx-font-range', (v) => { w.wxFontPx = v; }); }],
};
