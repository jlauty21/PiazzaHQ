// ── Layout editor: the slim top bar, the tabs of a widget's settings, and the live preview pinned under the bar ──

// Set by the Getting started list so its "Go" buttons land on the thing itself (used once, then cleared).
let _layoutOpenThemeNext = false;
let _settingsOpenNext = null;      // the label of a Settings section to open

function settingsOpenSection(label) {
  const btn = document.querySelector(`#settings-accordion .acc-section[data-acc="${CSS.escape(label)}"] > .acc-head`);
  if (!btn) return;
  const group = btn.closest('.acc-section').parentElement.closest('#settings-accordion > .acc-section');      // Updates, for one, sits inside Advanced
  jumpToSettingsResult({ sectionToggleBtn: btn, groupLabel: group ? group.dataset.acc : '' });
}

// ── The bar: which layout, undo, add a widget, and a ⋯ menu for everything you do once in a while ──
function layoutMoreMenu(open) {
  const menu = $('layout-more-menu'), btn = $('layout-more-btn');
  if (!menu || !btn) return;
  menu.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
document.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('#layout-more-btn')) layoutMoreMenu(false); });   // choosing an item closes it too
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') layoutMoreMenu(false); });

// A phone held sideways: the canvas fills the screen, and the settings column opens beside it with the Settings button (02-settings.css, at the end). Upright and on a computer
// the column is always there and none of this shows.
let _leSideOpen = false;
function layoutSide(open) {
  _leSideOpen = open;
  document.querySelector('.le-cols').classList.toggle('side-open', open);
  $('le-side-btn').setAttribute('aria-pressed', String(open));
}
// Android can turn the page itself (full screen only); an iPhone cannot, there the person turns it.
async function layoutTurn() {
  const root = document.documentElement;
  if (root.requestFullscreen && screen.orientation && screen.orientation.lock) {
    try { await root.requestFullscreen(); await screen.orientation.lock('landscape'); return; } catch { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
  }
  await appAlert('Turn your phone sideways and the layout fills the screen. If nothing happens, turn off the rotation lock of your phone.');
}

function wireLayoutBar() {
  $('layout-more-btn').addEventListener('click', () => layoutMoreMenu($('layout-more-menu').hidden));
  $('le-back').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $('layout-back').click(); });
  $('le-side-btn').addEventListener('click', () => { layoutSide(!_leSideOpen); $('le-side').scrollTop = 0; });
  $('le-turn-btn').addEventListener('click', layoutTurn);
  layoutSide(_leSideOpen);
  $('layout-add-btn').addEventListener('click', () => {
    layoutSide(true);
    const bar = document.querySelector('.layout-bar'), side = $('le-side');
    const box = getComputedStyle(side).overflowY === 'auto' ? side : $('content');      // on a computer that column scrolls on its own
    box.scrollBy({ top: $('layout-add-section').getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 8, behavior: 'smooth' });
  });
  livePinUpdate();
  if (_layoutOpenThemeNext) { _layoutOpenThemeNext = false; setTimeout(() => { const b = $('layout-theme-btn'); if (b) b.click(); }, 0); }
}

// ── A widget's settings in four tabs, so a calendar is not one very long page ──
const WS_TABS = [['content', 'Content'], ['style', 'Style'], ['position', 'Position'], ['rules', 'When to show']];
let _wsTab = 'content';            // stays put when you pick another widget: styling several in a row is common
const widgetPanelTab = (hasContent) => (_wsTab === 'content' && !hasContent ? 'style' : _wsTab);
function widgetPanelTabsHtml(tab, hasContent) {
  return `<div class="ws-tabs" role="tablist">${WS_TABS.filter(([id]) => id !== 'content' || hasContent).map(([id, label]) =>
    `<button type="button" class="ws-tab${id === tab ? ' active' : ''}" role="tab" aria-selected="${id === tab}" data-ws-tab="${id}">${label}</button>`).join('')}</div>`;
}
function wireWidgetPanelTabs(w) {
  const panel = $('widget-settings-panel');
  panel.querySelectorAll('[data-ws-tab]').forEach((b) => b.addEventListener('click', () => {
    _wsTab = b.dataset.wsTab;
    panel.querySelectorAll('[data-ws-tab]').forEach((x) => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); });
    panel.querySelectorAll('[data-ws-pane]').forEach((p) => { p.hidden = p.dataset.wsPane !== _wsTab; });
    if (_wsTab === 'position') renderFineTune(w);      // it measures itself, so it can only be drawn once it is on screen
  }));
}

// ── Live preview pinned under the bar ──
// While you are down in a widget's settings the canvas is scrolled away, so the real thing (the display page itself, zoomed in on this widget) shows here.
// Edits save on their own and the display page redraws by itself, so a change shows up about half a second later.
const LIVE_PIN_H = 150, LIVE_PIN_MIN_ZOOM = 0.55;
function livePinUpdate() {
  const pin = $('layout-live-pin'), canvas = $('editor-canvas'), panel = $('widget-settings-panel');
  if (!pin || !canvas || !panel) return;
  const w = selectedId && layoutWidgets.find((x) => x.id === selectedId);
  const barBottom = pin.parentElement.getBoundingClientRect().bottom;
  const show = !!w && !previewOn && canvas.getBoundingClientRect().bottom < barBottom + 20 && panel.getBoundingClientRect().bottom > barBottom + LIVE_PIN_H + 80;
  pin.classList.toggle('show', show);
  if (!w) { pin.innerHTML = ''; return; }              // nothing selected: stop the preview page, do not just hide it
  if (show) livePinDraw(pin, w);
}
function livePinDraw(pin, w) {
  const r = layoutOrientation === 'portrait' ? { tw: 1080, th: 1920 } : { tw: 1920, th: 1080 };
  const src = buildPreviewUrl(r.tw, r.th) + '&embedded=1';
  let f = pin.querySelector('iframe');
  if (!f || f.dataset.src !== src) {
    pin.innerHTML = '<iframe tabindex="-1" title="Live preview"></iframe>';
    f = pin.firstChild;
    f.dataset.src = src; f.src = src;
    f.addEventListener('load', () => [600, 2000, 4500].forEach((ms) => setTimeout(livePinUpdate, ms)));      // once it has drawn, find today in it
    f.style.width = r.tw + 'px'; f.style.height = r.th + 'px';
  }
  // A rotated or full-screen widget has no simple box on the page, so then the whole screen is shown.
  const disp = (cachedDisplays || []).find((d) => d.slug === currentDisplaySlug);
  const whole = w.photoFullscreenBg || (disp && Number(disp.rotation));
  const b = whole ? { x: 0, y: 0, w: 100, h: 100 } : w;
  const pw = pin.clientWidth, ph = pin.clientHeight, bw = b.w / 100 * r.tw, bh = b.h / 100 * r.th;
  const bx = b.x / 100 * r.tw, by = b.y / 100 * r.th;
  let z = Math.min(1, pw * 0.96 / bw, ph * 0.94 / bh), cx = bx + bw / 2, cy = by + bh / 2;
  if (z < LIVE_PIN_MIN_ZOOM && !whole) {      // a big calendar shown whole would be unreadable: show part of it at a readable size, around today when it has one
    z = LIVE_PIN_MIN_ZOOM;
    let t = null;
    try { t = f.contentDocument.querySelector(`[data-widget-id="${CSS.escape(String(w.id))}"] .today`); } catch { t = null; }
    const q = t && t.getBoundingClientRect();
    if (q && q.width) { cx = q.left + q.width / 2; cy = q.top + q.height / 2; } else { cx = bx; cy = by; }
    const hx = Math.min(pw / 2 / z, bw / 2), hy = Math.min(ph / 2 / z, bh / 2);      // never past the widget's own edges
    cx = Math.min(bx + bw - hx, Math.max(bx + hx, cx)); cy = Math.min(by + bh - hy, Math.max(by + hy, cy));
  }
  // never past the edge of the screen either: a widget at the edge had a black strip beside it
  const ex = pw / 2 / z, ey = ph / 2 / z;
  cx = r.tw > 2 * ex ? Math.min(r.tw - ex, Math.max(ex, cx)) : r.tw / 2;
  cy = r.th > 2 * ey ? Math.min(r.th - ey, Math.max(ey, cy)) : r.th / 2;
  f.style.transform = `translate(${pw / 2 - cx * z}px, ${ph / 2 - cy * z}px) scale(${z})`;
}
(function wireLivePin() {
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; livePinUpdate(); }); };
  const box = $('content');
  if (box) box.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
})();
