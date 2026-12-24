function drawWidgetSettingsPanel_Build_clock(_c) {
  const { w, _st } = _c;
  const analog = w.clockStyle === 'analog';
  _st.typeSpecificHtml = wsGroup('', wsTiles('clock-look', 'Style', WS_CLOCKS, analog ? w.analogStyle || 'line' : 'digital')
      + wsSlider('clock-font-range', 'Size', w.clockFontPx || 90, { min: 30, max: 400, step: 2 }))
    + (analog ? '' : wsGroup('', wsTimeFormat('clock-time-format', w.clockTimeFormat) + `<div id="clock-ampm-row"${w.clockTimeFormat === '24' ? ' hidden' : ''}>${wsAmPm('clock-ampm-case', w.clockAmpmCase)}</div>`));
}

function drawWidgetSettingsPanel_Build_datetime(_c) {
  const { w, _st } = _c;
  const sizes = [['dt-time-size', 'Time', w.dtTimeSizePx, 300], ['dt-seconds-size', 'Seconds', w.dtSecondsSizePx, 200], ['dt-ampm-size', 'AM/PM', w.dtAmpmSizePx, 200],
    ['dt-day-size', 'Day Name', w.dtDaySizePx, 200], ['dt-date-size', 'Date', w.dtDateSizePx, 200], ['dt-temp-size', 'Temperature', w.dtTempSizePx, 200]];
  _st.typeSpecificHtml = wsGroup('', wsTiles('dt-style-select', 'Style', WS_DATETIME, w.dtStyle || 'classic')
      + wsSlider('dt-font-range', 'Size', w.dtFontPx || 70, { min: 20, max: 300, step: 2 })
      + wsSeg('dt-align-select', 'Alignment', [['left', 'Left'], ['right', 'Right']], w.dtAlign || 'left'))
    + wsGroup('Show', wsSwitch('dt-show-date', 'Date', w.dtShowDate !== false)
      + wsSwitch('dt-show-seconds', 'Seconds', w.dtShowSeconds)
      + wsSwitch('dt-show-temp', 'Temperature', w.dtShowTemp, { help: 'For the place set in Settings, Weather' }))
    + wsGroup('Format', wsTimeFormat('dt-time-format', w.dtTimeFormat) + wsAmPm('dt-ampm-case-select', w.dtAmpmCase) + dateFormatOverrideRowHtml('dt-date-format-select', w.dtDateFormat))
    + wsMore('Size of each part', wsNote('Auto follows the Size above.') + sizes.map((x) => dtSizeOverrideRowHtml(...x)).join(''), sizes.some((x) => x[2]));
}

// The board a Whiteboard widget draws on: its own name if it has one, else one of its own (the same rule the display uses).
function wbBoardIdApp(w) { return String((w && w.wbBoard) || ('wb_' + (w && w.id))).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40) || 'wb'; }
