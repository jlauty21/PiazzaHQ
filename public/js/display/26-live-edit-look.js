// ── The look of the Live Edit settings (the full-screen panel of a widget on the wall) ──
// The panels are drawn by their own render/wire functions and keep their ids, classes and events. wasDress() runs over the finished panel and changes only
// how it looks and is touched, the same way as in the app: a few short choices become buttons side by side, a slider gets − and +, and each titled part becomes a card.

// Choices shown as pictures, from the lists the app uses (js/shared/widget-pics.js), by the id of the select.
const WAS_PICS = {
  'clock-analog-style': WS_CLOCKS, 'dt-style-select': WS_DATETIME, 'cal-layout-select': WS_CAL_LAYOUTS, 'cal-event-style-select': WS_CAL_LOOKS, 'cal-today-style-select': WS_CAL_TODAY,
  'up-layout-select': WS_LISTS, 'td2-layout-select': WS_LISTS, 'ag2-layout-select': WS_LISTS, 'wx-layout-select': WS_WX_LAYOUTS, 'wx-combo-style-select': WS_WX_COMBO,
  'rem-style-select': WS_REMINDERS, 'wb-bg': WS_BOARDS, 'photo-fit-select': WS_FITS, 'gh-ed-alert': GH_ALERT_PICS,
};
// The app's short names for the other choices, so both read the same.
const WAS_SAME = 'Same as screen', WAS_TIME = { default: WAS_SAME, 12: '2:30 PM', 24: '14:30' }, WAS_AMPM = { default: WAS_SAME, lower: 'pm', upper: 'PM' };
const WAS_NAMES = {
  'clock-time-format': WAS_TIME, 'dt-time-format': WAS_TIME, 'clock-ampm-case': WAS_AMPM, 
  'cal-view-select': { '1week': '1', '2week': '2', '3week': '3', '4week': '4', month: 'Month' }, 'cal-fullday-style-select': { highlight: 'Filled', dot: 'Dot', none: 'Plain text' },
  'cal-past-events-select': { show: 'Show', dim: 'Dim', hide: 'Hide' }, 'cal-week-start-select': { default: WAS_SAME }, 'wx-hourly-style': { hourly: 'By hour', parts: 'Parts of the day' },
  'lb-rankby': { streak: 'Days in a row', weekly: 'Chores this week' }, 'rcw-mode': { tonight: "Today's meal", chosen: 'One I pick' }, 'rcw-show': { ingredients: 'Ingredients', steps: 'Steps', both: 'Both' },
  'wb-border': { auto: 'Automatic', on: 'Always', off: 'None' }, 'wb-toolbar': { touch: 'When touched', always: 'Always' }, 'wb-auto': { never: 'Never', daily: 'Every day', hours: 'When not used' },
  'photo-mode-select': { all: 'All photos', selected: 'Only some' }, 'photo-interval-select': { '': 'Same as in Settings' }, 'photo-fadeduration-select': { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 8: '8' },
  'qr-preset': { text: 'Link or text', wifi: 'Your Wi-Fi' }, 'qr-encryption': { nopass: 'None' }, 'text-preset': { plain: 'Plain', heading: 'Heading', label: 'Label' },
  'cam-f-source': { url: 'Stream address', ha: 'Home Assistant' }, 'cam-fit': { contain: 'Whole picture', cover: 'Fill, edges cut off' },
  'cam-stream': { hold: 'Starts when needed, then stays a few minutes', event: 'Starts when needed (uses the least)', ready: 'Always ready (appears at once)', hours: 'Ready only at set hours' },
  'fm-subject': { filter: 'Many aircraft', flight: 'One flight', watch: 'My Flights' }, 'fm-filter-mode': { airline: 'An airline', type: 'One type of aircraft' },
};
// Labels that got a clearer or shorter name in the app.
const WAS_LABELS = {
  'cal-layout-select': 'Layout', 'cal-view-select': 'Weeks to Show', 'cal-past-events-select': 'Events that are over', 'cal-wrap-mode': 'Long event names', 'cal-decor-select': 'Decoration', 'wx-combo-style-select': 'Layout',
  'tc-align-select': 'Place in the box', 'photo-tag-select': 'Tag', 'photo-interval-select': 'Change every', 'photo-fadeduration-select': 'Seconds for the fade', 'photo-fit-select': 'Fit', 'qr-preset': 'What it opens',
  'fm-flight-kind': 'Find it by', 'up-layout-select': 'Style', 'td2-layout-select': 'Style', 'ag2-layout-select': 'Style',
};
// Settings few people touch, folded away under the same titles as in the app: [title, the ids in it, whether the line above the first one goes along].
const WAS_FOLDS = [
  ['Size of each part', ['dt-time-size', 'dt-seconds-size', 'dt-ampm-size', 'dt-day-size', 'dt-date-size', 'dt-temp-size'], true],
  ...['up', 'td2', 'ag2'].map((p) => ['Dates and times', [p + '-date-format-select', p + '-ampm-case-select']]),
  ['Name of the place', ['wx-location-font-range', 'wx-location-align-select']],
  ['Unit, rounding and name color', ['was-ha-unit', 'was-ha-scale', 'was-ha-decimals', 'was-ha-labelpx', 'was-ha-labelcolor']],
  ['Background and soft edges', ['photo-fullscreen-bg-toggle', 'pw-fade-top']],
];
const wasOpen = { id: null, titles: new Set() };      // what was opened stays open while the same widget's panel is drawn again
function wasFold(body) {
  if (wasOpen.id !== selectedWidgetId) { wasOpen.id = selectedWidgetId; wasOpen.titles.clear(); }
  for (const [title, ids, withHead] of WAS_FOLDS) {
    const rows = ids.map((id) => { const el = body.querySelector('#' + id); return el && el.closest('.was-group > *'); }).filter((r) => r && !r.closest('.was-more'));
    if (!rows.length) continue;
    const fold = document.createElement('details'), head = document.createElement('summary'), group = rows[0].parentElement;
    if (withHead && rows[0].previousElementSibling) rows.unshift(rows[0].previousElementSibling);
    fold.className = 'was-more'; head.textContent = title; fold.open = wasOpen.titles.has(title);
    fold.addEventListener('toggle', () => wasOpen.titles[fold.open ? 'add' : 'delete'](title));
    fold.append(head, ...rows); group.append(fold);
  }
}
function wasRename(sel) {
  const names = WAS_NAMES[sel.id] || (/-ampm-case-select$/.test(sel.id) ? WAS_AMPM : null), label = sel.parentElement.querySelector('label');
  if (names) [...sel.options].forEach((o) => { if (names[o.value] !== undefined && o.textContent !== names[o.value]) o.textContent = names[o.value]; });
  if (label && WAS_LABELS[sel.id]) { const text = [...label.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim()); if (text) text.nodeValue = WAS_LABELS[sel.id] + ' '; }      // its ⓘ stays
}
function wasDress(body) {
  // Titled parts → cards. Only the panel's own top level; elements are moved, not copied, so everything that listens to them still does.
  if (!body.querySelector(':scope > .was-group')) {
    let group = null;
    [...body.children].forEach((el) => {
      if (el.matches('.acc-section') || el.querySelector('.acc-section')) { group = null; return; }
      if (!group || el.classList.contains('was-section-label')) { group = document.createElement('div'); group.className = 'was-group'; el.before(group); }
      group.append(el);
    });
  }
  wasFold(body);
  body.querySelectorAll('.was-row > input[type="checkbox"]').forEach((c) => { if (c.parentElement.children.length === 2) c.parentElement.classList.replace('was-row', 'was-toggle-row'); });      // on or off: a switch beside its name
  body.querySelectorAll('.was-row > input[type="range"]').forEach((range) => {      // a slider on its own gets the row the others have
    const row = document.createElement('div'), val = range.nextElementSibling;
    row.className = 'was-range-row'; range.before(row); row.append(range);
    if (val && val.tagName === 'SPAN') { val.classList.add('was-range-val'); row.append(val); }
  });
  body.querySelectorAll('.was-row > select, .was-toggle-row > select').forEach((sel) => { if (!sel.multiple && !sel.dataset.dressed) { wasRename(sel); wasSegment(sel); } });
  body.querySelectorAll('.was-row > label').forEach((l) => { const t = l.firstChild; if (t && t.nodeType === 3 && /^\s*(Font Size|Text size)( \(px\))?\s*$/.test(t.nodeValue)) t.nodeValue = 'Text Size '; });
  body.querySelectorAll('.was-range-row').forEach((row) => {
    const range = row.querySelector('input[type="range"]');
    if (!range || row.querySelector('.was-step')) return;
    const label = row.parentElement.querySelector('label'), name = label ? label.textContent.trim() : '';
    if (name && !range.getAttribute('aria-label')) range.setAttribute('aria-label', name);
    const step = (dir, text, what) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'was-step'; b.textContent = text; b.setAttribute('aria-label', what);
      b.addEventListener('click', () => {
        const was = range.value;
        if (dir > 0) range.stepUp(); else range.stepDown();
        if (range.value !== was) ['input', 'change'].forEach((t) => range.dispatchEvent(new Event(t, { bubbles: true })));
      });
      return b;
    };
    range.before(step(-1, '−', 'Less')); range.after(step(1, '+', 'More'));
  });
}
// A few short choices, or ones with pictures: buttons that press the select, which stays in the page out of sight. Longer ones keep the list.
const WAS_SEG_MAX = 6, WAS_SEG_CHARS = 44;
function wasSegment(sel) {
  sel.dataset.dressed = '1';
  const pics = WAS_PICS[sel.id], box = document.createElement('div');
  box.className = pics ? 'was-tiles' : 'was-seg'; box.setAttribute('role', 'radiogroup');
  const label = sel.parentElement.querySelector('label');
  if (label) box.setAttribute('aria-label', label.textContent.trim());
  sel.after(box);
  const show = () => box.querySelectorAll('button').forEach((b) => { const on = b.dataset.v === sel.value; b.setAttribute('aria-checked', String(on)); b.disabled = sel.disabled; });
  const draw = () => {
    const opts = [...sel.options], fits = !!pics || opts.length >= 2 && opts.length <= WAS_SEG_MAX && !sel.querySelector('optgroup') && opts.reduce((n, o) => n + o.textContent.trim().length, 0) <= WAS_SEG_CHARS;
    sel.classList.toggle('was-hidden', fits); box.hidden = !fits;
    if (fits) { sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true'); } else { sel.removeAttribute('tabindex'); sel.removeAttribute('aria-hidden'); }
    box.replaceChildren(...(fits ? opts : []).map((o) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.v = o.value; const p = pics && pics.find((x) => x[0] === o.value); if (p) b.innerHTML = p[2] + `<span>${p[1]}</span>`; else b.textContent = o.textContent.trim(); return b; }));
    show();
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.v === sel.value) return;
    sel.value = b.dataset.v;
    ['input', 'change'].forEach((t) => sel.dispatchEvent(new Event(t, { bubbles: true })));
    show();
  });
  sel.addEventListener('change', show);
  new MutationObserver(draw).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });      // lists that arrive later, and the translation
  draw();
}
