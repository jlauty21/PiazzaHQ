// ── The pieces a widget's settings are made of ───────────────────────────────
// Every widget's Content tab is built from these, so they all look and work alike. The ids and events are those of plain controls: the wiring reads e.target.value / .checked as always.
//   wsGroup  a titled block          wsSwitch  on or off              wsSeg   two to four choices side by side
//   wsTiles  a choice with pictures  wsSlider  a number, with − and +  wsMore  folded away until asked for
const wsGroup = (title, html) => `<div class="ws-group">${title ? `<div class="ws-head">${title}</div>` : ''}${html}</div>`;
// What was opened stays open while the same widget is selected, also when its panel is drawn again.
const wsFold = { widget: null, open: {} };
const wsMore = (title, html, open) => {
  if (wsFold.widget !== selectedId) { wsFold.widget = selectedId; wsFold.open = {}; }
  return `<details class="ws-more" data-ws-more="${title}"${(wsFold.open[title] ?? open) ? ' open' : ''}><summary>${title}</summary>${html}</details>`;
};
const wsNote = (text) => `<p class="ws-note">${text}</p>`;
const wsSwitch = (id, label, on, { help = '', disabled = false, rowId = '' } = {}) => `<label class="settings-row ws-switch"${rowId ? ` id="${rowId}"` : ''}><span>${label}${help ? `<small>${help}</small>` : ''}</span><input type="checkbox" class="sw" id="${id}"${on ? ' checked' : ''}${disabled ? ' disabled' : ''}></label>`;
const wsField = (label, html, attrs = '') => `<div class="settings-row"${attrs}><label>${label}</label>${html}</div>`;
const wsSlider = (id, label, value, { min, max, step = 1, text = value + 'px', valId = id.replace(/-range$/, '') + '-val' }) => wsField(label, `<div class="range-row"><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><span class="range-val" id="${valId}">${text}</span></div>`);
// The select stays in the page, out of sight, and is what the wiring listens to; the buttons only press it.
const wsPick = (id, label, options, value, cls, face) => `<div class="settings-row"><label>${label}</label>
  <select id="${id}" class="ws-hidden" tabindex="-1" aria-hidden="true">${options.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('')}</select>
  <div class="${cls}" role="radiogroup" aria-label="${label}" data-ws-for="${id}">${options.map((o) => `<button type="button" role="radio" data-v="${o[0]}" aria-checked="${o[0] === value}">${face(o)}</button>`).join('')}</div></div>`;
const wsSeg = (id, label, options, value) => wsPick(id, label, options, value, 'ws-seg', ([, t]) => `<span>${t}</span>`);
const wsTiles = (id, label, options, value) => wsPick(id, label, options, value, 'ws-tiles', ([, t, pic]) => `${pic}<span>${t}</span>`);
const wsSelect = (id, label, options, value) => wsField(label, `<select class="form-input" id="${id}">${options.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('')}</select>`);
const WS_CORNERS = [['top-left', 'Top left', '↖'], ['top-right', 'Top right', '↗'], ['bottom-left', 'Bottom left', '↙'], ['bottom-right', 'Bottom right', '↘']];
const wsCorner = (id, label, value) => wsPick(id, label, WS_CORNERS, value, 'ws-seg', ([, t, arrow]) => `<span title="${t}" aria-label="${t}">${arrow}</span>`);
const wsTimeFormat = (id, value) => wsSeg(id, 'Time Format', [['default', 'Same as screen'], ['12', '2:30 PM'], ['24', '14:30']], value || 'default');
const wsAmPm = (id, value) => wsSeg(id, 'AM/PM Style', [['default', 'Same as screen'], ['lower', 'pm'], ['upper', 'PM']], value || 'default');

const wsOn = (id, type, fn) => { const e = $(id); if (e) e.addEventListener(type, fn); };
const wsRange = (id, set, text = (v) => v + 'px') => wsOn(id, 'input', (e) => { const v = parseInt(e.target.value, 10); set(v); $(id.replace(/-range$/, '') + '-val').textContent = text(v); });
const wsPicks = (w, map) => Object.entries(map).forEach(([id, key]) => wsOn(id, 'change', (e) => { w[key] = e.target.value; }));
const wsFlips = (w, map) => Object.entries(map).forEach(([id, key]) => wsOn(id, 'change', (e) => { w[key] = e.target.checked; }));

// After a panel is drawn: the buttons above get their clicks, and the plain sliders and checkboxes of every widget get the same look.
function wsDress(panel) {
  panel.querySelectorAll('[data-ws-more]').forEach((d) => d.addEventListener('toggle', () => { wsFold.open[d.dataset.wsMore] = d.open; }));
  panel.querySelectorAll('[data-ws-for]').forEach((box) => {
    const sel = $(box.dataset.wsFor), btns = [...box.querySelectorAll('button')];
    const show = () => btns.forEach((b) => { const on = b.dataset.v === sel.value; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    const pick = (b) => { if (b.dataset.v === sel.value) return; sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    sel.addEventListener('change', show);
    box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b); });
    box.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], i = btns.indexOf(document.activeElement);
      if (!d || i < 0) return;
      e.preventDefault();
      const v = btns[(i + d + btns.length) % btns.length].dataset.v;
      pick(btns.find((b) => b.dataset.v === v));
      const now = document.querySelector(`[data-ws-for="${sel.id}"] button[data-v="${v}"]`);      // the panel may have been drawn again
      if (now) now.focus({ preventScroll: true });
    });
    show();
  });
  panel.querySelectorAll('.range-row').forEach((row) => {
    const range = row.querySelector('input[type="range"]'), val = row.querySelector('.range-val'), box = row.closest('.settings-row'), label = box && box.querySelector('label');
    if (!range || !val || !label || label.contains(range) || row.querySelector('.ws-step') || box.querySelectorAll('.range-row').length > 1) return;
    const top = document.createElement('div');
    top.className = 'ws-top';
    label.before(top); top.append(label, val);
    if (!range.getAttribute('aria-label')) range.setAttribute('aria-label', label.textContent.trim());
    const step = (dir, text, name) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ws-step'; b.textContent = text; b.setAttribute('aria-label', name);
      b.addEventListener('click', () => {
        const was = range.value;
        if (dir > 0) range.stepUp(); else range.stepDown();
        if (range.value !== was) ['input', 'change'].forEach((t) => range.dispatchEvent(new Event(t, { bubbles: true })));
      });
      return b;
    };
    row.prepend(step(-1, '−', 'Less')); row.append(step(1, '+', 'More'));
  });
  panel.querySelectorAll('input[type="checkbox"]:not(.sw, .ws-chip input)').forEach((c) => {
    const row = c.closest('.toggle-row, .rot-check, .settings-row');
    if (row && row.querySelectorAll('input[type="checkbox"]').length === 1) c.classList.add('sw');      // a list to tick from keeps its boxes
  });
}

