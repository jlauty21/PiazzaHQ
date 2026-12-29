// ── Settings of the calendar widgets: Calendar (minical), Upcoming, Today, Agenda ──
// What a widget needs first is on top, then its calendars, then the rest folded away (_st.moreHtml). Only what the chosen layout uses is drawn at all.
const wsCount = (n) => (n === 0 ? 'Auto' : String(n));

function drawWidgetSettingsPanel_Build_minical(_c) {
  const { w, _st } = _c;
  const lay = w.calLayout || 'grid', grid = lay === 'grid', days = lay === 'days', font = w.calFontPx || 11;
  const wrap = CardGrid.calWrapMode(w), adaptive = lay === 'agenda' ? !!w.calWrap : wrap !== 'off';      // each layout reads its own setting, as the wall does
  const hours = (id, label, html) => wsField(label, `<select class="form-input" id="${id}">${html}</select>`);

  _st.typeSpecificHtml = wsGroup('', wsTiles('cal-layout-select', 'Layout', WS_CAL_LAYOUTS, lay)
      + (grid ? wsSeg('cal-view-select', 'Weeks to Show', [['1week', '1'], ['2week', '2'], ['3week', '3'], ['4week', '4'], ['month', 'Month']], w.calView || 'month')
          + wsTiles('cal-event-style-select', 'Event Look', WS_CAL_LOOKS, CardGrid.calEventStyle(w)) : '')
      + (days ? wsSlider('cal-days-count-range', 'Days to Show', w.calDaysCount || 5, { min: 1, max: 7, text: w.calDaysCount || 5 })
          + `<div id="cal-days-start-row"${Number(w.calDaysCount) === 7 ? '' : ' hidden'}>${wsSeg('cal-days-start-select', 'First Day', [['today', 'Today'], ['week', 'Start of the week']], w.calDaysStart === 'week' ? 'week' : 'today')}</div>`
          + `<div class="ws-pair">${hours('cal-days-from-select', 'Hours From', CardGrid.calHourOptions(0, 23, w.calDaysFrom ?? 8))}${hours('cal-days-to-select', 'Hours To', CardGrid.calHourOptions(1, 24, w.calDaysTo ?? 20))}</div>`
          + wsNote('An earlier or later event stretches its day, so nothing is left out.')
          + wsSwitch('cal-days-people-toggle', 'Show Family', w.calDaysPeople !== false, { help: 'Everyone in their color, with chores done today' }) : '')
      + (grid || days ? wsSwitch('cal-view-button-toggle', 'Week / Month button', !!w.calViewButton, { help: 'Tap it on the wall to switch views' }) : '')
      + (lay === 'agenda' ? wsSlider('cal-agenda-days-range', 'Days to Show', w.calAgendaDays || 14, { min: 3, max: 30, text: w.calAgendaDays || 14 }) : '')
      + (lay === 'strip' ? wsSlider('cal-strip-days-range', 'Days to Show', w.calStripDays || 7, { min: 3, max: 10, text: w.calStripDays || 7 }) : '')
      + wsSlider('cal-font-range', 'Text Size', font, { min: 6, max: 64 }));

  const today = `<div class="settings-row"><label>Color for today</label>
      <div id="cal-today-color-swatches" style="display:flex;gap:8px;flex-wrap:wrap"></div>
      <div class="ws-color"><input type="color" id="cal-today-color-custom" value="${w.calTodayColor || '#d23a3a'}" aria-label="Color for today"><span>${w.calTodayColor ? 'Custom color' : 'The theme\'s own color'}</span>
        ${w.calTodayColor ? '<button type="button" class="ws-link" id="cal-today-color-reset-btn">Use Theme Default</button>' : ''}</div></div>`;
  const badge = (key, label, help, on, inner) => wsSwitch(`cal-show-${key}s-toggle`.replace('weathers', 'weather'), label, on, { help }) + `<div class="ws-sub" id="cal-${key}-more"${on ? '' : ' hidden'}>${inner}</div>`;
  _st.moreHtml = (grid ? wsMore('Colors', wsSwitch('cal-color-coding-toggle', 'Color Coding', w.calColorCoding !== false, { help: 'Off: plain text, no dots or highlights' })
        + `<div id="cal-fullday-style-row"${w.calColorCoding !== false ? '' : ' hidden'}>${wsSeg('cal-fullday-style-select', 'All-day events', [['highlight', 'Filled'], ['dot', 'Dot'], ['none', 'Plain text']], w.calFullDayColorStyle || 'highlight')}</div>`
        + wsSelect('cal-multiday-style-select', 'Events over several days', [['bar', 'Bar — spans across the days'], ['dot', 'Dot — listed like a regular event, each day'], ['start', 'Start day only — listed once, on the day it starts'], ['line', 'Line — thin underline, name once'], ['stripe', 'Stripe — colored edge on the cell']], w.calMultiDayStyle || 'bar')
        + wsTiles('cal-today-style-select', 'Today', WS_CAL_TODAY, w.calTodayStyle || 'circle') + today
        + wsSelect('cal-decor-select', 'Decoration', [['none', 'None (normal)'], ['postit', 'Post-it notes'], ['icon:star', 'Stars'], ['icon:sparkle', 'Sparkles'], ['icon:ornament', 'Ornaments'], ['icon:egg', 'Easter eggs'], ['icon:pumpkin', 'Pumpkins'], ['icon:leaf', 'Leaves'], ['icon:balloon', 'Balloons']], w.calDecor || 'none'))
      : wsMore('Colors', wsSwitch('cal-color-coding-toggle', 'Color Coding', w.calColorCoding !== false, { help: 'Off: plain text, no dots or highlights' })))
    + (grid || lay === 'agenda' ? wsMore('Busy and past days', (grid ? wsSelect('cal-wrap-mode', 'Long event names', [['off', 'Off — single line, cut with "…"'], ['clamp2', 'Wrap, max 2 lines'], ['on', 'On — wrap to as many lines as needed']], wrap) : '')
        + wsSwitch('cal-adaptive-font-toggle', 'Shrink a name that just misses the line', w.calAdaptiveFontSizing, { help: 'By up to 2px. Needs long names to wrap.', disabled: !adaptive })
        + (grid ? wsSlider('cal-max-events-range', 'Events per day', w.calMaxEventsPerDay || 0, { min: 0, max: 10, text: wsCount(w.calMaxEventsPerDay || 0) })
          + wsSlider('cal-max-lines-range', 'Lines per day', w.calMaxLines || 0, { min: 0, max: 12, text: wsCount(w.calMaxLines || 0) })
          + wsNote('Auto shows as many as fit.')
          + wsSeg('cal-past-events-select', 'Events that are over', [['show', 'Show'], ['dim', 'Dim'], ['hide', 'Hide']], w.pastEvents || 'show')
          + wsSwitch('cal-dim-past-toggle', 'Dim Past Days', w.calDimPast) : '')) : '')
    + (grid ? wsMore('Weather, reminders and stickers',
        badge('weather', 'Show Weather', 'The forecast on each day that has one', w.calShowWeather, wsSelect('cal-weather-style-select', 'Style', [['badge', 'Corner badge (icon + high)'], ['row', 'Forecast row (icon + high/low)'], ['icon', 'Icon only']], w.calWeatherStyle || 'badge')
          + wsSeg('cal-weather-unit-select', 'Units', [['', 'Same as screen'], ['fahrenheit', '°F'], ['celsius', '°C']], w.wxUnit || '')
          + wsCorner('cal-weather-position-select', 'Position', w.calWeatherPosition || 'top-right') + wsSlider('cal-weather-size-range', 'Size', w.calWeatherSizePx || Math.round(font * 1.4), { min: 8, max: 48 }))
        + badge('reminder', 'Show Reminders', 'Trash day and the like, from your Reminders widget', w.calShowReminders, wsCorner('cal-reminder-position-select', 'Position', w.calReminderPosition || 'top-left')
          + wsSlider('cal-reminder-size-range', 'Size', w.calReminderSizePx || Math.round(font * 1.4), { min: 8, max: 48 })
          + wsSlider('cal-reminder-textsize-range', 'Size when it is a word', w.calReminderTextSizePct || 100, { min: 50, max: 200, step: 10, text: (w.calReminderTextSizePct || 100) + '%' }))
        + badge('sticker', 'Show Stickers', 'One for each kid who earned a sticker that day', w.calShowStickers, wsCorner('cal-sticker-position-select', 'Position', w.calStickerPosition || 'top-right')
          + wsSlider('cal-sticker-size-range', 'Size', w.calStickerSizePx || Math.round(font * 2), { min: 8, max: 60 }))) : '')
    + wsMore('Dates and times', (grid ? wsSeg('cal-week-start-select', 'Week Starts On', [['default', 'Same as screen'], ['0', 'Sunday'], ['1', 'Monday']], w.calWeekStart || 'default') : '')
        + (grid || lay === 'agenda' ? wsSwitch('cal-show-end-time-toggle', 'Show End Times', w.calShowEndTime) : '')
        + wsAmPm('cal-ampm-case-select', w.calAmpmCase) + dateFormatOverrideRowHtml('cal-date-format-select', w.calDateFormat));
}

function drawWidgetSettingsPanel_Wire_minical(_c) {
  const { w } = _c;
  const pick = (id, key, value = (v) => v) => wsOn(id, 'change', (e) => { w[key] = value(e.target.value); });
  const flip = (id, key, after) => wsOn(id, 'change', (e) => { w[key] = e.target.checked; if (after) after(e.target.checked); });
  const show = (id) => (on) => { $(id).hidden = !on; };
  wsOn('cal-layout-select', 'change', (e) => { w.calLayout = e.target.value; drawWidgetSettingsPanel(); });      // each layout has its own settings
  wsOn('cal-event-style-select', 'change', (e) => { w.calEventStyle = e.target.value; drawWidgetSettingsPanel(); });      // "Long event names" follows the look until it is chosen
  wsOn('cal-wrap-mode', 'change', (e) => { w.calWrap = e.target.value; if ($('cal-adaptive-font-toggle')) $('cal-adaptive-font-toggle').disabled = w.calWrap === 'off'; });
  pick('cal-view-select', 'calView'); pick('cal-week-start-select', 'calWeekStart'); pick('cal-date-format-select', 'calDateFormat'); pick('cal-ampm-case-select', 'calAmpmCase');
  pick('cal-multiday-style-select', 'calMultiDayStyle'); pick('cal-fullday-style-select', 'calFullDayColorStyle'); pick('cal-today-style-select', 'calTodayStyle'); pick('cal-decor-select', 'calDecor');
  pick('cal-past-events-select', 'pastEvents'); pick('cal-days-start-select', 'calDaysStart'); pick('cal-days-from-select', 'calDaysFrom', Number); pick('cal-days-to-select', 'calDaysTo', Number);
  pick('cal-weather-style-select', 'calWeatherStyle'); pick('cal-weather-position-select', 'calWeatherPosition'); pick('cal-weather-unit-select', 'wxUnit', (v) => v || undefined);      // '' follows Settings, Weather: the field the Weather widgets use
  pick('cal-reminder-position-select', 'calReminderPosition'); pick('cal-sticker-position-select', 'calStickerPosition');
  flip('cal-color-coding-toggle', 'calColorCoding', (on) => { if ($('cal-fullday-style-row')) $('cal-fullday-style-row').hidden = !on; });
  flip('cal-adaptive-font-toggle', 'calAdaptiveFontSizing'); flip('cal-dim-past-toggle', 'calDimPast'); flip('cal-view-button-toggle', 'calViewButton'); flip('cal-show-end-time-toggle', 'calShowEndTime'); flip('cal-days-people-toggle', 'calDaysPeople');
  flip('cal-show-weather-toggle', 'calShowWeather', show('cal-weather-more')); flip('cal-show-reminders-toggle', 'calShowReminders', show('cal-reminder-more')); flip('cal-show-stickers-toggle', 'calShowStickers', show('cal-sticker-more'));
  wsRange('cal-font-range', (v) => { w.calFontPx = v; });
  wsRange('cal-weather-size-range', (v) => { w.calWeatherSizePx = v; }); wsRange('cal-reminder-size-range', (v) => { w.calReminderSizePx = v; }); wsRange('cal-sticker-size-range', (v) => { w.calStickerSizePx = v; });
  wsRange('cal-reminder-textsize-range', (v) => { w.calReminderTextSizePct = v; }, (v) => v + '%');
  wsRange('cal-max-events-range', (v) => { w.calMaxEventsPerDay = v; }, wsCount); wsRange('cal-max-lines-range', (v) => { w.calMaxLines = v; }, wsCount);
  wsRange('cal-agenda-days-range', (v) => { w.calAgendaDays = v; }, String); wsRange('cal-strip-days-range', (v) => { w.calStripDays = v; }, String);
  wsRange('cal-days-count-range', (v) => { w.calDaysCount = v; $('cal-days-start-row').hidden = v !== 7; }, String);
  if ($('cal-today-color-swatches')) {
    renderColorSwatches('cal-today-color-swatches', 'cal-today-color-custom', w.calTodayColor, (val) => { w.calTodayColor = val; autoSaveLayout(); drawWidgetSettingsPanel(); });      // swatches are buttons: the panel's own auto-save does not see them
    wsOn('cal-today-color-custom', 'input', (e) => { w.calTodayColor = e.target.value; });
    wsOn('cal-today-color-custom', 'change', () => drawWidgetSettingsPanel());      // only when the picker closes, not in mid-drag
    wsOn('cal-today-color-reset-btn', 'click', () => { delete w.calTodayColor; autoSaveLayout(); drawWidgetSettingsPanel(); });
  }
}

// Upcoming (up), Today (td) and Agenda (ag) are the same settings under their own names.
function wsEventList({ w, _st }, p, font) {
  const on = (key, dflt) => (dflt ? w[p + key] !== false : !!w[p + key]);
  _st.typeSpecificHtml = wsGroup('', wsTiles(`${p}-layout-select`, 'Style', WS_LISTS, w[p + 'Layout'] || 'list')
      + (p === 'ag' ? wsSlider('ag-days-range', 'Days to Show', w.agDays || 7, { min: 1, max: 30, text: w.agDays || 7 }) : '')
      + wsSlider(`${p}-font-range`, 'Text Size', w[p + 'FontPx'] || font, { min: 8, max: 56 }))
    + wsGroup('Show', wsSwitch(`${p}-show-time`, p === 'up' ? 'Date and time' : 'Time', on('ShowTime', true)) + wsSwitch(`${p}-show-end`, 'End time', on('ShowEnd', true))
      + wsSwitch(`${p}-show-source`, 'Name of the calendar', on('ShowSource', true)) + wsSwitch(`${p}-show-notes`, 'Notes', on('ShowNotes', false))
      + (p === 'up' ? '' : wsSwitch(`${p}-show-ongoing`, 'Trips and visits on a line of their own', on('ShowOngoing', false), { help: 'Like "day 2 of 5", for events over several days' }))
      + (p === 'ag' ? wsSwitch('ag-show-reminders', 'Show Reminders', on('ShowReminders', false), { help: 'Trash day and the like, from your Reminders widget' }) : ''));
  _st.moreHtml = wsMore('Dates and times', wsAmPm(`${p}-ampm-case-select`, w[p + 'AmpmCase']) + dateFormatOverrideRowHtml(`${p}-date-format-select`, w[p + 'DateFormat']));
}
function wsEventListWire({ w }, p) {
  wsOn(`${p}-layout-select`, 'change', (e) => { w[p + 'Layout'] = e.target.value; });
  wsRange(`${p}-font-range`, (v) => { w[p + 'FontPx'] = v; }); wsRange(`${p}-days-range`, (v) => { w[p + 'Days'] = v; }, String);
  [['time', 'Time'], ['end', 'End'], ['source', 'Source'], ['notes', 'Notes'], ['ongoing', 'Ongoing'], ['reminders', 'Reminders']].forEach(([id, key]) => wsOn(`${p}-show-${id}`, 'change', (e) => { w[`${p}Show${key}`] = e.target.checked; }));
  wsOn(`${p}-date-format-select`, 'change', (e) => { w[p + 'DateFormat'] = e.target.value; });
  wsOn(`${p}-ampm-case-select`, 'change', (e) => { w[p + 'AmpmCase'] = e.target.value; });
}
const drawWidgetSettingsPanel_Build_upcoming = (_c) => wsEventList(_c, 'up', 14);
const drawWidgetSettingsPanel_Build_today = (_c) => wsEventList(_c, 'td', 15);
const drawWidgetSettingsPanel_Build_agenda = (_c) => wsEventList(_c, 'ag', 14);

// Which calendars, for all of the above and the Day Card. The lists are filled in by populateSourceFilterList() and its two neighbors.
const WS_LOCATION_KEY = { minical: 'calShowLocation', agenda: 'agShowLocation', upcoming: 'upShowLocation', today: 'tdShowLocation' };
function drawWidgetSettingsPanel_Build_isCalendarWidget(_c) {
  const { w, _st } = _c;
  const loading = '<div class="ws-note" style="padding:0">Loading calendars…</div>', key = WS_LOCATION_KEY[w.type];
  _st.contentHtml = wsGroup('Calendars', `<div class="settings-row"><div id="source-filter-list" style="display:flex;flex-direction:column;gap:8px">${loading}</div></div>`
      + wsSwitch('show-multiday-toggle', 'Events over several days', w.showMultiDay !== false)
      + (key ? wsSwitch('show-location-toggle', 'Show Location', w[key] !== false, { help: 'For calendars that have it turned on in Settings, Calendars' }) : ''))
    + (_st.moreHtml || '')
    + wsMore('Options for each calendar', wsNote('Only on this widget: how strong a calendar shows, and whether its locations do.')
      + wsField('Strength', `<div id="feed-opacity-override-list" style="display:flex;flex-direction:column;gap:10px">${loading}</div>`)
      + `<div class="settings-row"${key ? '' : ' hidden'}><label>Location</label><div id="feed-location-override-list" style="display:flex;flex-direction:column;gap:10px">${loading}</div></div>`);
}
