// ── Navigation ───────────────────────────────────────────────────────────────
// Phone: a bar at the bottom with Home, Calendar, Family, Screens and More (Photos, Settings, Updates, Feedback and ideas, Help). Computer: the same buttons in a sidebar, with
// Photos and Settings on it and no More. Which one you get is only CSS (01-base.css, 900px). Every tab keeps its own .tab[data-tab] button, also where it is not shown (the
// layout editor belongs to Screens), so the rest of the app opens a tab the way it always has: by clicking its button.
// Which four are on the phone's bar, and their order, is each phone's own choice (More > Change the bottom bar); the sidebar follows the same order and shows them all.

const NAV_TABS = ['favorites', 'calendars', 'family', 'displays', 'photos', 'settings', 'layout'], NAV_USUAL = NAV_TABS.slice(0, 4), NAV_MAX = 4;
const navBtn = (t) => $('main-tabs').querySelector(`.tab[data-tab="${t}"]`);
const navHidden = (t) => { const b = navBtn(t); return !b || b.classList.contains('profile-hidden-tab'); };     // this person's view leaves it out
function navChosen() {
  try {
    const kept = JSON.parse(localStorage.getItem('nav_bar'));
    const list = Array.isArray(kept) ? NAV_TABS.filter((t) => kept.includes(t)).sort((a, b) => kept.indexOf(a) - kept.indexOf(b)) : [];
    if (list.length) return list;
  } catch { /* nothing kept, or no storage */ }
  return NAV_USUAL.slice();
}
// What this person has on the bar. Without the screens but with the layouts, Layouts takes the place of Screens.
function navOnBar() {
  const list = navChosen();
  const swap = navHidden('displays') && !list.includes('layout');
  return list.map((t) => (t === 'displays' && swap ? 'layout' : t)).filter((t) => !navHidden(t)).slice(0, NAV_MAX);
}
function navArrange() {
  const bar = $('main-tabs'), on = navOnBar(), order = [...on, ...NAV_TABS.filter((t) => !on.includes(t))];
  NAV_TABS.forEach((t) => navBtn(t).classList.toggle('nav-on', on.includes(t)));
  if ([...bar.querySelectorAll('.tab')].map((b) => b.dataset.tab).join() !== order.join()) order.forEach((t) => bar.insertBefore(navBtn(t), $('nav-more')));
}

// Called by renderTab() and whenever a tab button changes: which button is lit, and where the dots go.
function navSync() {
  const bar = $('main-tabs');
  if (!bar || holdDragging) return;                                         // a button is in the air: its order is being decided
  navArrange();
  const at = (t) => currentTab === t, on = navOnBar();
  const inScreens = at('layout') && !on.includes('layout') && !navHidden('displays');       // the layout editor belongs to Screens, unless it has a button of its own
  bar.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', at(b.dataset.tab) || (b.dataset.tab === 'displays' && inScreens)));
  bar.classList.toggle('layout-alone', navHidden('displays') || on.includes('layout'));     // Layouts in the sidebar too
  $('nav-more').classList.toggle('active', !on.includes(inScreens ? 'displays' : currentTab));
  bar.querySelectorAll('.tab, #nav-more').forEach((b) => { if (b.classList.contains('active')) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('nav-more-dot').classList.toggle('show', ['settings', 'displays'].some((t) => !on.includes(t) && $(t + '-tab-dot').classList.contains('show')));
  if (!at('layout')) $('content').classList.remove('content-wide');
  if (!at('layout') && !at('displays')) screensSub = 'screens';             // coming from another page, Screens opens on the devices
}

function navMore(open) {
  const s = $('more-sheet');
  s.classList.toggle('open', open);
  $('nav-more').setAttribute('aria-expanded', String(open));
  if (!open) return;
  const on = navOnBar();                                                    // the pages with no button on the bar; Layouts only for someone who cannot reach it through Screens
  $('more-tabs').innerHTML = NAV_TABS.filter((t) => !on.includes(t) && !navHidden(t) && (t !== 'layout' || navHidden('displays')))
    .map((t) => `<button type="button" class="more-row" data-more="${t}">${navFace(t)}</button>`).join('');
  const first = s.querySelector('.more-row:not([hidden])');
  if (first) first.focus({ preventScroll: true });
}

const navFace = (t) => navBtn(t).querySelector('.tab-ic').outerHTML + '<span>' + navBtn(t).querySelector('.tab-label').innerHTML + '</span>';

function navKeep(list) { try { localStorage.setItem('nav_bar', JSON.stringify(list)); } catch { /* it lasts until the app is closed */ } navSync(); }
// The buttons this person sees, in their new order; one that is hidden for them keeps its place.
function navReorder(seen) {
  const rest = [...seen], list = navChosen().flatMap((t) => (navHidden(t) && !seen.includes(t) ? [t] : rest.length ? [rest.shift()] : []));
  return [...list, ...rest];
}
// More > Change the bottom bar. Every tap or drag counts at once, so there is nothing to save.
function navEdit(list) {
  if (list) navKeep(list);
  const chosen = navChosen(), on = chosen.filter((t) => !navHidden(t)), off = NAV_TABS.filter((t) => !chosen.includes(t) && !navHidden(t));
  const box = $('nav-edit-list'), act = document.activeElement && document.activeElement.dataset ? { ...document.activeElement.dataset } : {};
  const name = (t) => escapeHtml(navBtn(t).querySelector('.tab-label').textContent);
  box.innerHTML = `<div class="nav-edit-head hold-stay">On the bar</div>
    ${on.map((t) => `<div class="nav-edit-row" data-nav-row="${t}">${navFace(t)}
      <button type="button" class="nav-edit-out" data-nav-act="out" data-nav-tab="${t}" ${on.length > 1 ? '' : 'disabled'} aria-label="Take off the bar">✕</button>
      ${holdGripHtml(`data-nav-act="move" data-nav-tab="${t}"`)}</div>`).join('')}
    <div class="nav-edit-head" data-nav-more>Under More</div>
    ${off.map((t) => `<div class="nav-edit-row" data-nav-row="${t}">${navFace(t)}
      <button type="button" class="nav-edit-in" data-nav-act="in" data-nav-tab="${t}" ${on.length < NAV_MAX ? '' : 'disabled'} aria-label="Put on the bar">＋</button>
      ${holdGripHtml(`data-nav-act="move" data-nav-tab="${t}"`)}</div>`).join('')}`;
  box.querySelectorAll('[data-nav-act]').forEach((b) => {
    b.title = b.getAttribute('aria-label'); b.setAttribute('aria-label', b.title + ': ' + name(b.dataset.navTab));
    b.addEventListener('click', () => {
      const t = b.dataset.navTab;
      if (b.dataset.navAct === 'in') navEdit([...chosen, t]);
      if (b.dataset.navAct === 'out') navEdit(chosen.filter((x) => x !== t));
    });
  });
  if (act.navAct) {                                                         // the keyboard stays on the button that was pressed
    const again = box.querySelector(`[data-nav-act="${act.navAct}"][data-nav-tab="${act.navTab}"]:not(:disabled)`) || box.querySelector(`[data-nav-tab="${act.navTab}"]:not(:disabled)`);
    if (again) again.focus({ preventScroll: true });
  }
}

// A row was dragged in the sheet: what stands above "Under More" is on the bar. A fifth button takes the place of the last one; the bar is never empty.
function navEditDropped(row) {
  const rows = [...$('nav-edit-list').children], t = row.dataset.navRow;
  const on = rows.slice(0, rows.findIndex((r) => 'navMore' in r.dataset)).filter((r) => r.dataset.navRow).map((r) => r.dataset.navRow);
  if (on.length > NAV_MAX) on.splice(on[NAV_MAX] === t ? NAV_MAX - 1 : NAV_MAX, 1);
  if (on.length) navEdit(navReorder(on)); else navEdit();
}

(function wireNav() {
  const bar = $('main-tabs'), sheet = $('more-sheet');
  if (!bar || !sheet) return;
  $('nav-more').addEventListener('click', () => navMore(!sheet.classList.contains('open')));
  sheet.addEventListener('click', (e) => {
    const row = e.target.closest('[data-more]');
    if (!row && e.target !== sheet) return;
    navMore(false);
    if (!row) return;
    if (row.dataset.more === 'help') return helpOpen();
    if (row.dataset.more === 'bar') { navEdit(); edit.classList.add('open'); $('nav-edit-close').focus({ preventScroll: true }); return; }
    const go = { updates: ['settings', 'Version & License'], feedback: ['settings', 'Feedback & Ideas'] }[row.dataset.more] || [row.dataset.more];
    if (go[1]) _settingsOpenNext = go[1];
    navBtn(go[0]).click();
  });
  const edit = $('nav-edit'), shut = () => { edit.classList.remove('open'); $('nav-more').focus(); };
  $('nav-edit-close').addEventListener('click', shut);
  edit.addEventListener('click', (e) => { if (e.target === edit) shut(); });
  $('nav-edit-reset').addEventListener('click', () => { try { localStorage.removeItem('nav_bar'); } catch { /* ignore */ } navSync(); navEdit(); });
  wireHoldDrag($('nav-edit-list'), { items: () => [...$('nav-edit-list').children], drop: navEditDropped });
  // On the phone's bar itself: hold a button and slide it sideways. Layouts may stand in for Screens there (navOnBar).
  const barItems = () => (getComputedStyle($('nav-more')).display === 'none' ? [] : [...bar.querySelectorAll('.tab.nav-on')]);
  wireHoldDrag(bar, { items: barItems, axis: 'x', drop: () => {
    const chosen = navChosen();
    navKeep(navReorder(barItems().map((b) => b.dataset.tab).map((t) => (t === 'layout' && !chosen.includes(t) ? 'displays' : t))));
  } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (edit.classList.contains('open')) shut(); else if (sheet.classList.contains('open')) { navMore(false); $('nav-more').focus(); }
  });
  // the update check and the per-person view change a button's classes on their own
  const seen = new MutationObserver(navSync);
  [$('settings-tab-dot'), $('displays-tab-dot'), ...bar.querySelectorAll('.tab')].forEach((b) => seen.observe(b, { attributes: true, attributeFilter: ['class'] }));
  navSync();
})();

// ── The Screens page: its two tabs, Screens (the devices) and Layouts (each layout, where it is showing, and Edit) ──
var screensSub = 'screens';                                                 // kept, so "‹ Screens" in the editor goes back to the list it was opened from
function wireScreensTabs() {
  const show = (sub) => {
    screensSub = sub;
    document.querySelectorAll('[data-screens-sub]').forEach((b) => b.classList.toggle('active', b.dataset.screensSub === sub));
    $('screens-devices').hidden = sub !== 'screens';
    $('screens-layouts').hidden = sub !== 'layouts';
  };
  const noLayouts = document.querySelector('.tab[data-tab="layout"]').classList.contains('profile-hidden-tab');   // this person may not see the layouts
  $('screens-tabs').hidden = noLayouts;
  document.querySelectorAll('[data-screens-sub]').forEach((b) => b.addEventListener('click', () => { show(b.dataset.screensSub); $('content').scrollTop = 0; }));
  show(noLayouts ? 'screens' : screensSub);
}
function openLayoutPage(sub, slug) {
  layoutSubTab = sub;
  if (slug) { currentDisplaySlug = slug; try { localStorage.setItem('lastEditedDisplay', slug); } catch { /* ignore */ } }
  document.querySelector('.tab[data-tab="layout"]').click();
}
function layoutPlaceText(names) {
  if (!names.length) return 'Not on a screen';
  if (names.length === 1) return `Showing on ${names[0]}`;
  return `Showing on ${names[0]} and ${names.length - 1} more`;
}
async function renderScreensLayouts() {
  const box = $('screens-layouts');
  if (!box || document.querySelector('.tab[data-tab="layout"]').classList.contains('profile-hidden-tab')) return;
  let layouts = [], screens = [];
  try { [layouts, screens] = await Promise.all([getDisplaysList(true), apiFetch('/api/screens')]); } catch { /* the list below stays empty */ }
  if ($('screens-layouts') !== box) return;                                 // the tab changed while we waited
  layouts = Array.isArray(layouts) ? layouts : [];
  screens = (Array.isArray(screens) ? screens : []).filter((s) => !String(s.device_id).startsWith('preview_'));
  // a screen with no layout picked, or one whose layout is gone, shows the first
  const slugOn = (s) => (layouts.some((l) => l.slug === s.assigned_display_slug) ? s.assigned_display_slug : (layouts[0] || {}).slug);
  const on = (l) => screens.filter((s) => slugOn(s) === l.slug).map((s) => s.name || 'Unnamed display');
  box.innerHTML = `
    ${layouts.map((l) => `<div class="swipe-wrap" data-swipe-layout="${escapeHtml(l.slug)}">
      <div class="swipe-bg" aria-hidden="true"><span class="swipe-bg-dup">${phqIco('screen')} Apply</span><span class="swipe-bg-del">Delete</span></div>
      <div class="settings-card list-row swipe-card">
        <div class="lr-main"><div class="lr-name notranslate">${escapeHtml(l.name)}</div><div class="lr-sub">${escapeHtml(layoutPlaceText(on(l)))}</div></div>
        <button type="button" class="screens-btn" data-edit-layout="${escapeHtml(l.slug)}">Edit</button>
      </div>
    </div>`).join('')}
    ${layouts.length ? '<p class="swipe-hint">Swipe a layout left to delete it, or right to show it on a screen.</p>' : ''}
    <div class="screens-actions">
      <button type="button" class="screens-btn" id="screens-new-layout">${phqIco('plus')} New layout…</button>
      <button type="button" class="screens-btn" data-layout-page="saved">Start from a template</button>
      <button type="button" class="screens-btn" data-layout-page="profiles">Manage layouts</button>
      <button type="button" class="screens-btn" data-layout-page="tablet">Tablet and phone pages</button>
    </div>`;
  box.querySelectorAll('[data-edit-layout]').forEach((b) => b.addEventListener('click', () => openLayoutPage('editor', b.dataset.editLayout)));
  box.querySelectorAll('[data-layout-page]').forEach((b) => b.addEventListener('click', () => openLayoutPage(b.dataset.layoutPage)));
  $('screens-new-layout').addEventListener('click', () => openLayoutWizard());
  box.querySelectorAll('[data-swipe-layout]').forEach((wrap) => {
    const layout = layouts.find((l) => l.slug === wrap.dataset.swipeLayout);
    wireRowSwipe(wrap, { left: () => deleteLayoutFromList(layout, layouts, on(layout)), right: () => applyLayoutFromList(layout, layouts, screens, slugOn) });
  });
}

// One row that slides under the finger (or the mouse): let go past 90px and it does left() or right(); less, or a scroll, and it only slides back.
// It may start on the row's button too, because that is where a thumb lands; a swipe never counts as a tap on it.
function wireRowSwipe(wrap, { left, right }) {
  const card = wrap.querySelector('.swipe-card'), FAR = 90;
  let from = null, dx = 0, sliding = false, swiped = false;
  const look = (x) => {
    card.style.transform = x ? `translateX(${x}px)` : '';
    wrap.classList.toggle('swipe-left', x < 0);
    wrap.classList.toggle('swipe-right', x > 0);
    wrap.classList.toggle('swipe-armed', Math.abs(x) >= FAR);
  };
  card.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button || e.target.closest('input:not([type="checkbox"]), textarea, select, canvas, video')) return;      // these use a sideways finger themselves
    from = { x: e.clientX, y: e.clientY }; dx = 0; sliding = false; swiped = false;
  });
  card.addEventListener('pointermove', (e) => {
    if (!from || !e.isPrimary) return;
    if (holdDragging) { from = null; return; }                              // held and lifted: it is being moved, not swiped (25a-hold-drag.js)
    dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (!sliding) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { from = null; return; }      // up or down: a scroll
      if (Math.abs(dx) <= 8) return;
      sliding = swiped = true;
      card.style.transition = 'none';
      try { card.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    }
    look(right ? dx : Math.min(0, dx));
  });
  const end = (act) => {
    if (!from) return;
    from = null;
    if (!sliding) return;
    setTimeout(() => { swiped = false; }, 400);                             // not every browser sends a click after a slide
    card.style.transition = 'transform .2s';
    look(0);
    if (act && dx <= -FAR) left(); else if (act && right && dx >= FAR) right();
  };
  card.addEventListener('pointerup', () => end(true));
  card.addEventListener('pointercancel', () => end(false));
  card.addEventListener('click', (e) => { if (swiped) { swiped = false; e.preventDefault(); e.stopPropagation(); } }, true);
}

async function deleteLayoutFromList(layout, layouts, places) {
  const next = layouts.find((l) => l.slug !== layout.slug);
  if (!next) { showToast('This is your only layout, so it stays.'); return; }
  const ask = !places.length ? `Delete "${layout.name}"? This can't be undone.`
    : places.length === 1 ? `Delete "${layout.name}"? ${places[0]} will show "${next.name}" instead. This can't be undone.`
      : `Delete "${layout.name}"? It is on ${places.length} screens, which will show "${next.name}" instead. This can't be undone.`;
  if (!await appConfirm(ask)) return;
  const r = await apiFetch(`/api/displays/${layout.id}`, { method: 'DELETE' });
  if (r && r.error) { showToast('❌ ' + r.error); return; }
  if (currentDisplaySlug === layout.slug) currentDisplaySlug = next.slug;                  // the editor does not open on it any more
  try { if (localStorage.getItem('lastEditedDisplay') === layout.slug) localStorage.removeItem('lastEditedDisplay'); } catch { /* ignore */ }
  showToast('Layout deleted');
  await renderScreensLayouts();
  loadScreens();                                                            // the devices' own layout menus
}

async function applyLayoutFromList(layout, layouts, screens, slugOn) {
  const after = () => { renderScreensLayouts(); loadScreens(); };
  if (!screens.length) { showToast('No screens yet.'); return; }
  if (screens.length > 1) { openApplyToDevice(layout, screens, layouts, { after }); return; }
  if (slugOn(screens[0]) === layout.slug) { showToast('Already showing this layout'); return; }
  const r = await apiFetch('/api/screens/' + encodeURIComponent(screens[0].device_id) + '/assign', { method: 'POST', body: JSON.stringify({ display: layout.slug }) });
  if (r && r.error) { showToast('❌ ' + r.error); return; }
  showToast(r.delivered ? 'Applied. The device is showing it now.' : 'Saved. It will show when the device is online.');
  after();
}
