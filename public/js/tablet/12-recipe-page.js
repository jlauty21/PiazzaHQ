// The /tablet web app, part 12: a page that shows one recipe on the whole screen (a page whose "kind" is "recipes", chosen in Pages). Cook from the tablet: the ingredients on one side to tick off,
// the steps on the other to check off as you go (the next one is lit), each step with a timer that goes on counting if you leave the page, a bigger or smaller text, and the servings. The page opens
// with tonight's planned dinner, the last recipe, or the recipe list (the page's own setting), and "Recipes" in its top bar goes to the list: what is on the menu this week, and a search.
// What was ticked, the servings and the running timers are kept on this tablet for 12 hours, so a page that reloads itself after an update does not lose its place. While a recipe is open the
// tablet does not dim itself to photos, and it does not reload for an update while a timer is running.
// The same view also lives in a "Recipe" tile (card ref 'recipe'): a tile three cells wide and two high or more shows it in place, a smaller one (or any tile on a phone) shows what step you are on and opens it on the
// whole screen when tapped. Each view (a page, a tile) is its own state in TBR.s with its own host element (st.host); a tile's host is kept between redraws of the grid and put back into the tile's slot (tbRcMount).
'use strict';
const TBR = { s: {}, tick: null };
const TBR_SCALES = [0.85, 1, 1.25, 1.55, 1.9];
const TBR_KEEP_MS = 12 * 3600 * 1000, TBR_AWAKE_MS = 3 * 3600 * 1000;
// What each person at this tablet prefers, kept on the device (the settings sheet, the gear on the page): keep the screen on while cooking or follow the idle setting, check things off with a tap or a double tap,
// amounts as written / metric / US, and how loud the timer is.
const TBR_DEF = { awake: 'cooking', check: 'tap', units: '', vol: 2 }, TBR_VOL = [0, 0.08, 0.25, 0.7];
function tbRpPrefs() {
  let o = {}; try { o = JSON.parse(tbStore('phq_tb_rpset') || '{}') || {}; } catch { o = {}; }
  return { awake: o.awake === 'off' ? 'off' : 'cooking', check: o.check === 'double' ? 'double' : 'tap', units: o.units === 'metric' || o.units === 'us' ? o.units : '', vol: Number.isInteger(o.vol) && o.vol >= 0 && o.vol <= 3 ? o.vol : TBR_DEF.vol };
}
const tbRpSetPref = (k, v) => { const p = tbRpPrefs(); p[k] = v; tbStore('phq_tb_rpset', JSON.stringify(p)); };
const tbRpUrl = (id, servings) => '/api/recipes/' + id + '?' + [servings ? 'servings=' + servings : '', tbRpPrefs().units ? 'units=' + tbRpPrefs().units : ''].filter(Boolean).join('&');
const tbRpKey = (st) => 'phq_tb_rp_' + TB.id + '_' + st.sid;
const tbRpScale = () => { const n = Number(tbStore('phq_tb_rpscale')); return n >= 0 && n < TBR_SCALES.length && tbStore('phq_tb_rpscale') !== '' ? n : 1; };

function tbRpMake(sid, kind) { return { sid, kind, host: null, start: 'tonight', full: null, view: 'load', id: 0, r: null, servings: 0, ticks: [], done: [], timers: {}, tab: 'steps', q: '', fav: false, list: [], total: 0, meals: [], booted: false, seq: 0 }; }
function tbRpState(page) {
  const st = TBR.s[page.id] || (TBR.s[page.id] = tbRpMake(page.id, 'page'));
  st.start = page.recipe_start || 'tonight';
  return st;
}
function tbRpTileState(tile) {
  const k = 'tile_' + tile.id, st = TBR.s[k] || (TBR.s[k] = tbRpMake(k, 'tile'));
  st.start = (tile.card_config || {}).start || 'tonight';
  return st;
}
function tbRpSave(st) {
  if (!TB.layout || TB.preview) return;
  if (!st.id) { tbStore(tbRpKey(st), null); return; }
  const timers = {}; Object.entries(st.timers).forEach(([k, t]) => { timers[k] = { end: t.end, ringing: !!t.ringing }; });
  tbStore(tbRpKey(st), JSON.stringify({ id: st.id, servings: st.servings, ticks: st.ticks, done: st.done, timers, at: Date.now() }));
}
function tbRpLoadSaved(st) {
  try { const o = JSON.parse(tbStore(tbRpKey(st)) || 'null'); return o && Number(o.id) > 0 ? o : null; } catch { return null; }
}

// ── showing the page (called by tbRedraw whenever the page is drawn; it keeps what is on screen unless the page changed) ──────────────────────────────────────────────────
function tbRpShow(grid, page) {
  const editing = !!TB.edit, st = tbRpState(page);
  if (editing) {
    if (grid.dataset.rp !== 'edit') { grid.dataset.rp = 'edit'; grid.innerHTML = '<div class="tb-rp"><div class="rp-note"><b>This page shows a recipe.</b><span>To put tiles on it, open Pages and choose Tiles for this page.</span></div></div>'; }
    return;
  }
  if (grid.dataset.rp !== page.id) {
    grid.dataset.rp = page.id;
    grid.innerHTML = '<div class="tb-rp" id="tb-rp"></div>';
    st.host = grid.firstElementChild; tbRpWire(st);
    tbRpDraw(st);
    if (!st.booted) { st.booted = true; tbRpBoot(st); }
  }
  tbRpFit(st);
}
function tbRpWire(st) { st.host._rpst = st; st.host.addEventListener('click', tbRpClick); st.host.addEventListener('input', tbRpInput); }
// The text size, and one column or two: a page by the size of the screen, a tile by its own width.
function tbRpFit(st) {
  const rp = st.host; if (!rp) return;
  const tile = st.kind === 'tile' && !st.full, narrow = tile ? (rp.clientWidth || 0) < 680 : tbRpNarrow();
  if (rp.classList.contains('narrow') !== narrow) rp.classList.toggle('narrow', narrow);
  rp.classList.toggle('tile', tile);
  rp.style.setProperty('--rps', String(TBR_SCALES[tbRpScale()] * (tile ? 0.8 : 1)));
}
const tbRpNarrow = () => tbPhone() || window.innerHeight > window.innerWidth || window.innerWidth < 860;

// ── what the page starts with ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function tbRpBoot(st) {
  const saved = tbRpLoadSaved(st), now = Date.now(), fresh = !!saved && now - (saved.at || 0) < TBR_KEEP_MS;
  const running = !!saved && Object.values(saved.timers || {}).some((t) => t && t.end > now - 120000);       // a timer still going (or only just finished) is never walked away from
  const start = st.start || 'tonight';
  if (saved && (running || (start !== 'pick' && (fresh || start === 'last')))) { await tbRpOpen(st, saved.id, fresh || running ? saved : { servings: 0, ticks: [], done: [], timers: {} }); return; }
  if (start === 'tonight') {
    const r = await tbApi('/api/meals?from=' + tbDayStr(0) + '&to=' + tbDayStr(0)), list = tbOk(r) ? tbList(r).filter((m) => m.recipe_id) : [];
    const m = list.find((x) => (x.slot || 'dinner') === 'dinner') || list[0];
    if (m) { await tbRpOpen(st, Number(m.recipe_id), null); return; }
  }
  st.view = 'pick'; tbRpDraw(st); tbRpLoadPick(st);
}
async function tbRpOpen(st, id, keep) {
  const n = ++st.seq;
  st.view = 'load'; st.id = id; tbRpDraw(st);
  const r = await tbApi(tbRpUrl(id, keep && keep.servings));
  if (n !== st.seq) return;
  if (!tbOk(r) || !r.title) { st.id = 0; st.r = null; st.view = 'pick'; tbRpSave(st); tbRpDraw(st); tbRpLoadPick(st); if (r && !r.__networkError) tbToast('That recipe is not available any more.'); return; }
  st.r = r; st.servings = r.servings;
  st.ticks = keep && Array.isArray(keep.ticks) ? keep.ticks.filter((i) => i < (r.ingredients || []).length) : [];
  st.done = keep && Array.isArray(keep.done) ? keep.done.filter((i) => i < (r.steps || []).length) : [];
  st.timers = {};
  if (keep && keep.timers) Object.entries(keep.timers).forEach(([k, t]) => { if (t && t.end && (r.steps || []).some((s) => String(s.id) === k)) st.timers[k] = { end: t.end, ringing: !!t.ringing, lastBeep: 0 }; });
  st.view = 'cook'; st.tab = st.tab || 'steps';
  tbRpSave(st); tbRpDraw(st); tbRpTickNow();
  const cur = st.host && st.host.querySelector('.rp-step.cur'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'center' });
}
async function tbRpRescale(st, servings) {
  const r = await tbApi(tbRpUrl(st.id, servings));
  if (!tbOk(r) || !r.title || st.view !== 'cook') return;
  st.r = r; st.servings = r.servings; tbRpSave(st); tbRpDraw(st);
}

// ── drawing ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function tbRpDraw(st) {
  const rp = st.host; if (!rp || !TB.layout) return;
  rp.dataset.view = st.view; rp.dataset.tab = st.tab;
  if (st.view === 'load') { rp.innerHTML = '<div class="rp-note"><b>Getting the recipe…</b></div>'; return; }
  if (st.view === 'pick') { tbRpDrawPick(rp, st); return; }
  tbRpDrawCook(rp, st);
}
function tbRpDrawCook(rp, st) {
  const keep = { ing: (rp.querySelector('.rp-ing') || {}).scrollTop || 0, steps: (rp.querySelector('.rp-steps') || {}).scrollTop || 0 };
  const r = st.r, ings = r.ingredients || [], steps = r.steps || [], mins = (r.prep_min || 0) + (r.cook_min || 0);
  const cur = steps.findIndex((_, i) => !st.done.includes(i));
  let group = null;
  const ingHtml = ings.map((i, n) => {
    const head = (i.group_label || '') !== group ? ((group = i.group_label || ''), group ? `<li class="rp-group">${tbEsc(group)}</li>` : '') : '';
    return head + `<li><button type="button" class="tb-rowchk rp-ingrow${st.ticks.includes(n) ? ' got' : ''}" data-rp="ing" data-i="${n}" role="checkbox" aria-checked="${st.ticks.includes(n)}"><span class="tb-box${st.ticks.includes(n) ? ' on' : ''}"></span><span class="tb-rowtext">${tbEsc(i.display || i.raw || i.name)}</span></button></li>`;
  }).join('');
  const stepHtml = steps.map((s, n) => {
    const done = st.done.includes(n), t = st.timers[String(s.id)];
    return `<li class="rp-step${done ? ' done' : ''}${n === cur ? ' cur' : ''}" data-rp="step" data-i="${n}"><span class="rp-sn">${done ? '✓' : n + 1}</span><span class="rp-st">${tbEsc(s.text)}</span>${s.timer_sec ? `<button type="button" class="tb-btn rp-timer${t ? (t.ringing ? ' ring' : ' run') : ''}" data-rp="timer" data-i="${n}" data-sec="${tbEsc(s.timer_sec)}">${tbRpTimerHtml(s, t)}</button>` : ''}</li>`;
  }).join('');
  rp.innerHTML = `<div class="rp-bar">
      <button type="button" class="tb-btn" data-rp="list">‹ Recipes</button>
      <div class="rp-title"><h1>${tbEsc(r.title)}</h1><span class="rp-meta">${[mins ? `<span>${mins} <span>min</span></span>` : '', `<span>${ings.length} ingredient${ings.length === 1 ? '' : 's'}</span>`, `<span>${steps.length} step${steps.length === 1 ? '' : 's'}</span>`].filter(Boolean).join(' · ')}</span></div>
      <div class="rp-tools"><span class="tb-serv"><button type="button" class="tb-btn tb-small" data-rp="serv" data-d="-1" aria-label="Fewer servings">−</button><b>${tbEsc(st.servings)}</b> <span>servings</span><button type="button" class="tb-btn tb-small" data-rp="serv" data-d="1" aria-label="More servings">+</button></span>
        <span class="rp-size"><button type="button" class="tb-btn tb-small" data-rp="size" data-d="-1" aria-label="Smaller text" ${tbRpScale() === 0 ? 'disabled' : ''}>A−</button><button type="button" class="tb-btn tb-small" data-rp="size" data-d="1" aria-label="Bigger text" ${tbRpScale() === TBR_SCALES.length - 1 ? 'disabled' : ''}>A+</button></span>
        <button type="button" class="tb-btn tb-small" data-rp="again">Start over</button>${tbRpWin(st)}<button type="button" class="tb-btn tb-small" data-rp="set" aria-label="Cooking settings">${phqIco('gear')}</button></div></div>
    <div class="rp-timers" id="rp-timers"></div>
    <div class="tb-segs rp-tabs" role="tablist"><button type="button" class="tb-seg${st.tab === 'ing' ? ' on' : ''}" data-rp="tab" data-tab="ing">Ingredients <small>${st.ticks.length}/${ings.length}</small></button><button type="button" class="tb-seg${st.tab === 'steps' ? ' on' : ''}" data-rp="tab" data-tab="steps">Steps <small>${st.done.length}/${steps.length}</small></button></div>
    <div class="rp-cols"><section class="rp-ing" aria-label="Ingredients"><h2>Ingredients <small>${st.ticks.length}/${ings.length}</small></h2>${r.photo ? `<img class="rp-photo" src="${tbEsc(r.photo)}" alt="">` : ''}<ul class="tb-itemlist">${ingHtml || '<li class="tb-empty">No ingredients.</li>'}</ul></section>
      <section class="rp-steps" aria-label="Steps"><h2>Steps <small>${st.done.length}/${steps.length}</small></h2>${steps.length && st.done.length === steps.length ? '<p class="rp-all">All done. Enjoy!</p>' : ''}<ol class="rp-steplist">${stepHtml || '<li class="tb-empty">This recipe has no steps.</li>'}</ol><button type="button" class="tb-btn rp-again-end" data-rp="again">Start over</button>${r.notes ? `<div class="rp-notes"><b>Notes</b><p>${tbEsc(r.notes)}</p></div>` : ''}</section></div>`;
  const a = rp.querySelector('.rp-ing'), b = rp.querySelector('.rp-steps'); if (a) a.scrollTop = keep.ing; if (b) b.scrollTop = keep.steps;
  tbRpTimersStrip(st);
}
async function tbRpLoadPick(st) {
  const [m, l] = await Promise.all([tbApi('/api/meals?from=' + tbDayStr(0) + '&to=' + tbDayStr(6)), tbApi('/api/recipes?q=' + encodeURIComponent(st.q.trim()) + (st.fav ? '&favorite=1' : ''))]);
  if (st.view !== 'pick') return;
  if (tbOk(m)) st.meals = tbList(m).filter((x) => x.recipe_id).sort((a, b) => (a.date + (a.slot || 'dinner')).localeCompare(b.date + (b.slot || 'dinner')));
  const all = tbOk(l) ? tbList(l) : []; st.total = all.length; st.list = all.slice(0, 48);
  tbRpDrawPick(st.host, st, true);
}
function tbRpDrawPick(rp, st, listOnly) {
  if (!rp) return;
  const day = (d) => { const n = Math.round((new Date(d + 'T12:00') - new Date(tbDayStr(0) + 'T12:00')) / 86400000); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(d + 'T12:00').toLocaleDateString(tbLocale(), { weekday: 'long' }); };
  const slot = (s) => ({ breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' }[s || 'dinner'] || 'Dinner');
  const menu = st.meals.length ? `<h2>On the menu</h2><div class="rp-menu">${st.meals.map((m) => `<button type="button" class="rp-card menu" data-rp="open" data-id="${tbEsc(m.recipe_id)}"><small><span>${tbEsc(day(m.date))}</span> · <span>${tbEsc(slot(m.slot))}</span></small><b>${tbEsc(m.title)}</b></button>`).join('')}</div>` : '';
  const cards = st.list.length ? st.list.map((x) => {
    const t = (x.prep_min || 0) + (x.cook_min || 0);
    return `<button type="button" class="rp-card" data-rp="open" data-id="${tbEsc(x.id)}">${x.photo ? `<span class="rp-cardpic" style="background-image:url('${tbEsc(x.photo)}')"></span>` : '<span class="rp-cardpic none">' + phqIco('plate') + '</span>'}<b>${tbEsc(x.title)}</b><small>${[t ? `<span>${t} <span>min</span></span>` : '', x.favorite ? '★' : ''].filter(Boolean).join(' · ')}</small></button>`;
  }).join('') : `<p class="tb-empty">${st.q || st.fav ? 'No recipes found.' : 'There are no recipes yet. Add some in the app, under Recipes.'}</p>`;
  const more = st.total > st.list.length ? `<p class="rp-more">Showing ${st.list.length} of ${st.total}. Search to find the others.</p>` : '';
  if (listOnly && rp.querySelector('#rp-cards')) { rp.querySelector('#rp-menu').innerHTML = menu; rp.querySelector('#rp-cards').innerHTML = cards + more; return; }
  rp.innerHTML = `<div class="rp-bar"><div class="rp-title"><h1>Choose a recipe</h1></div>${tbRpWin(st)}<button type="button" class="tb-btn tb-small" data-rp="set" aria-label="Cooking settings">${phqIco('gear')}</button>${st.r ? `<button type="button" class="tb-btn" data-rp="back">‹ Back to <span class="notranslate">${tbEsc(st.r.title)}</span></button>` : ''}</div>
    <div class="rp-pick"><div id="rp-menu">${menu}</div>
    <div class="rp-search"><input class="tb-input" id="rp-q" type="search" placeholder="Search recipes or ingredients…" aria-label="Search recipes" value="${tbEsc(st.q)}" autocomplete="off"><button type="button" class="tb-seg tb-toggle${st.fav ? ' on' : ''}" data-rp="fav" aria-pressed="${st.fav}">★ Favorites</button></div>
    <div class="rp-cards" id="rp-cards">${cards}${more}</div></div>`;
}

// The button of a tile's view: open it on the whole screen, or put it back.
const tbRpWin = (st) => st.kind !== 'tile' || TB.preview ? '' : st.full ? '<button type="button" class="tb-btn tb-small rp-x" data-rp="close" aria-label="Close">✕ Close</button>' : '<button type="button" class="tb-btn tb-small" data-rp="full" aria-label="Full screen">⤢</button>';

// ── timers ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The words are in their own elements so each is translated on its own (the clock is just numbers).
const tbRpLeft = (t) => Math.max(0, Math.round((t.end - Date.now()) / 1000));
function tbRpTimerHtml(s, t) {
  if (!t) return phqIco('timer') + ' <span class="rp-tv">' + tbClock(s.timer_sec) + '</span> <span>Start</span>';
  const left = tbRpLeft(t);
  return left ? phqIco('timer') + ' <span class="rp-tv">' + tbClock(left) + '</span> <span>Stop</span>' : '<span>Time is up! Tap to stop</span>';
}
function tbRpTimersStrip(st) {
  const box = st.host && st.host.querySelector('.rp-timers'); if (!box || !st.r) return;
  const live = (st.r.steps || []).map((s, n) => ({ s, n, t: st.timers[String(s.id)] })).filter((x) => x.t);
  box.innerHTML = live.map((x) => `<button type="button" class="rp-chip${x.t.ringing ? ' ring' : ''}" data-rp="goto" data-i="${x.n}" data-key="${tbEsc(x.s.id)}"><span>Step ${x.n + 1}</span> <b>${tbRpLeft(x.t) ? tbEsc(tbClock(tbRpLeft(x.t))) : '<span>Time is up!</span>'}</b></button>`).join('');
  box.classList.toggle('on', !!live.length);
}
function tbRpTickNow() {
  const now = Date.now();
  let changed = false;
  Object.values(TBR.s).forEach((st) => {
    if (!st.r) return;
    (st.r.steps || []).forEach((s) => {
      const t = st.timers[String(s.id)]; if (!t) return;
      if (!t.ringing && t.end <= now) {                                                   // it has just run out
        t.ringing = true; t.since = now; t.lastBeep = 0; changed = true; tbRpSave(st);
        if (!st.host || !st.host.isConnected) tbToast(`Timer is up: ${st.r.title || 'recipe'}, step ${(st.r.steps || []).indexOf(s) + 1}`, 8000);
      }
      if (t.ringing && now - (t.since || now) < 90000 && now - (t.lastBeep || 0) > 3000) { t.lastBeep = now; tbRpBeep(); }       // it goes on ringing for a minute and a half, or until it is tapped
    });
  });
  Object.values(TBR.s).forEach((st) => {
    if (st.view !== 'cook' || !st.r || !st.host || !st.host.isConnected) return;
    st.host.querySelectorAll('[data-rp="timer"]').forEach((b) => {
      const s = (st.r.steps || [])[Number(b.dataset.i)], t = s && st.timers[String(s.id)]; if (!s) return;
      const html = tbRpTimerHtml(s, t); if (b.dataset.h !== html) { b.dataset.h = html; b.innerHTML = html; }
      b.classList.toggle('run', !!t && !t.ringing); b.classList.toggle('ring', !!t && !!t.ringing);
    });
    tbRpTimersStrip(st);
  });
  document.querySelectorAll('[data-rcsum]').forEach((el) => { const st = TBR.s['tile_' + el.dataset.rcsum]; if (st) { const t = tbRcSummary(st).state; if (el.textContent !== t) el.textContent = t; } });       // a small tile's line counts down
  tbRpAwakeSync();
  if (changed) tbRedraw();                                                                // the page tabs show which page is ringing
}
const tbRpTimersOf = (st) => Object.values(st.timers || {});
const tbRpBusy = () => Object.values(TBR.s).some((st) => tbRpTimersOf(st).length);          // a timer is running or ringing: the page must not reload under it
const tbRpRinging = (pageId) => !!TBR.s[pageId] && tbRpTimersOf(TBR.s[pageId]).some((t) => t.ringing);
// A recipe that is open keeps the tablet from dimming to photos (hands that are busy do not touch the screen), for up to three hours without a touch.
const tbRpKeepOn = () => {
  if (tbRpPrefs().awake !== 'cooking') return false;                                       // the setting "Keep the screen on": while cooking (the default) or follow the idle setting
  const open = Object.values(TBR.s).some((st) => st.view === 'cook' && !!st.host && st.host.isConnected);        // a recipe is on the screen: a page, a tile that shows it, or a tile opened full screen
  return (open && Date.now() - TB.lastTouch < TBR_AWAKE_MS) || tbRpBusy();
};
// A phone has no idle photo screen and leaves the screen to its own lock, but while cooking it is asked to stay lit (the wake lock, or the hidden video on plain http) and let go again afterwards.
function tbRpAwakeSync() {
  if (!tbPhone()) { TB.rpAwake = false; return; }
  const want = tbRpKeepOn(); if (want === !!TB.rpAwake) return;
  TB.rpAwake = want;
  if (want) tbKeepAwake();
  else { if (TB.lock) { try { TB.lock.release(); } catch { /* already gone */ } TB.lock = null; } if (TB.video) { try { TB.video.pause(); } catch { /* ignore */ } } }
}
// The timer's alarm: three short beeps, as loud as the setting says (Off still buzzes a phone and rings on the screen).
function tbRpBeep() {
  try { if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 300]); } catch { /* not supported */ }
  const v = TBR_VOL[tbRpPrefs().vol]; if (!v) return;
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)(), g = a.createGain(); g.gain.value = v; g.connect(a.destination);
    [0, 0.25, 0.5].forEach((t) => { const o = a.createOscillator(); o.frequency.value = 880; o.connect(g); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.15); });
    setTimeout(() => { try { a.close(); } catch { /* closed */ } }, 1200);
  } catch { /* no sound */ }
}
if (!TBR.tick) TBR.tick = setInterval(tbRpTickNow, 500);

// ── touches ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function tbRpClick(e) {
  const b = e.target.closest('[data-rp]'), st = e.currentTarget._rpst; if (!b || !st || !TB.layout) return;
  const what = b.dataset.rp, i = Number(b.dataset.i);
  const toggle = (arr, n) => { const k = arr.indexOf(n); if (k >= 0) arr.splice(k, 1); else arr.push(n); };
  tbFeedback('tap');
  if ((what === 'ing' || what === 'step') && !tbRpChecked(b, what + ':' + i)) return;            // with "a double tap" the first tap only marks the row
  if (what === 'open') { tbRpOpen(st, Number(b.dataset.id), null); return; }
  if (what === 'set') { tbRpSettings(st); return; }
  if (what === 'full') { tbRpFull(st); return; }
  if (what === 'close') { tbRpUnfull(st); return; }
  if (what === 'list') { st.view = 'pick'; tbRpDraw(st); tbRpLoadPick(st); return; }
  if (what === 'back') { st.view = 'cook'; tbRpDraw(st); return; }
  if (what === 'fav') { st.fav = !st.fav; tbRpLoadPick(st); b.classList.toggle('on', st.fav); b.setAttribute('aria-pressed', String(st.fav)); return; }
  if (what === 'tab') { st.tab = b.dataset.tab; const rp = st.host; if (rp) { rp.dataset.tab = st.tab; rp.querySelectorAll('.rp-tabs .tb-seg').forEach((x) => x.classList.toggle('on', x === b)); } return; }
  if (what === 'size') { const n = Math.max(0, Math.min(TBR_SCALES.length - 1, tbRpScale() + Number(b.dataset.d))); tbStore('phq_tb_rpscale', String(n)); tbRpDraw(st); Object.values(TBR.s).forEach(tbRpFit); return; }
  if (!st.r || st.view !== 'cook') return;
  if (what === 'serv') { tbRpRescale(st, Math.max(1, st.servings + Number(b.dataset.d))); return; }
  if (what === 'again') {
    if (tbRpTimersOf(st).length || st.ticks.length || st.done.length) { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Tap again to start over'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Start over'; } }, 4000); return; } }
    st.ticks = []; st.done = []; st.timers = {}; tbRpSave(st); tbRpDraw(st); const first = st.host.querySelector('.rp-steps'); if (first) first.scrollTop = 0; return;
  }
  if (what === 'ing') { toggle(st.ticks, i); tbRpSave(st); tbRpDraw(st); return; }
  if (what === 'goto') {
    const t = st.timers[b.dataset.key];
    if (t && t.ringing) { delete st.timers[b.dataset.key]; tbRpSave(st); tbRpDraw(st); tbRedraw(); return; }       // a tap on a chip that is ringing stops it
    const el = st.host.querySelector(`.rp-step[data-i="${i}"]`); st.tab = 'steps'; const rp = st.host; if (rp) rp.dataset.tab = 'steps';
    st.host.querySelectorAll('.rp-tabs .tb-seg').forEach((x) => x.classList.toggle('on', x.dataset.tab === 'steps'));
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return;
  }
  if (what === 'timer') {
    e.stopPropagation();
    const s = (st.r.steps || [])[i]; if (!s) return;
    const key = String(s.id);
    if (st.timers[key]) delete st.timers[key]; else st.timers[key] = { end: Date.now() + s.timer_sec * 1000, ringing: false, lastBeep: 0 };      // a second tap stops it
    tbRpSave(st); tbRpDraw(st); tbRedraw(); return;
  }
  if (what === 'step') {
    const wasCur = st.done.length < (st.r.steps || []).length && !st.done.includes(i);
    toggle(st.done, i); tbRpSave(st); tbRpDraw(st);
    if (wasCur) { const next = st.host.querySelector('.rp-step.cur'); if (next && next.scrollIntoView) next.scrollIntoView({ block: 'center', behavior: 'smooth' }); }       // checking a step off brings up the next one
  }
}
let tbRpLast = null;
function tbRpChecked(el, key) {
  if (tbRpPrefs().check !== 'double') return true;
  const now = Date.now();
  if (tbRpLast && tbRpLast.key === key && now - tbRpLast.at < 600) { tbRpLast = null; return true; }
  tbRpLast = { key, at: now }; el.classList.add('pending'); setTimeout(() => el.classList.remove('pending'), 600);
  return false;
}
// The settings sheet (the gear): each choice applies at once and is kept on this device.
function tbRpSettings(owner) {
  const { box, close } = tbSheet('', true), sheet = box.firstElementChild;
  const seg = (k, opts, cur) => `<div class="tb-segs wrap" role="group">${opts.map(([v, l]) => `<button type="button" class="tb-seg${String(cur) === String(v) ? ' on' : ''}" data-k="${k}" data-v="${tbEsc(v)}" aria-pressed="${String(cur) === String(v)}">${tbEsc(l)}</button>`).join('')}</div>`;
  const draw = () => {
    const p = tbRpPrefs();
    sheet.innerHTML = `<h2>Cooking settings</h2>
      <div class="rp-set"><b>Keep the screen on</b>${seg('awake', [['cooking', 'While cooking'], ['off', 'Use the idle setting']], p.awake)}<small>While a recipe is open the screen does not dim to photos, and a phone stays lit.</small></div>
      <div class="rp-set"><b>Check things off with</b>${seg('check', [['tap', 'A tap'], ['double', 'A double tap']], p.check)}<small>A double tap stops a stray touch from checking off an ingredient or a step.</small></div>
      <div class="rp-set"><b>Amounts</b>${seg('units', [['', 'As written'], ['metric', 'Metric (g, ml)'], ['us', 'US (cups, oz)']], p.units)}<small>Cups, ounces and pounds become grams and milliliters, and the other way round. Teaspoons, tablespoons and counts stay.</small></div>
      <div class="rp-set"><b>Timer volume</b>${seg('vol', [[0, 'Off'], [1, 'Low'], [2, 'Medium'], [3, 'High']], p.vol)}<button type="button" class="tb-btn tb-small" data-test>Play a test</button></div>
      <div class="tb-row"><button type="button" class="tb-btn primary" data-close>Done</button></div>`;
  };
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { close(); return; }
    if (e.target.closest('[data-test]')) { tbRpBeep(); return; }
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, v = k === 'vol' ? Number(b.dataset.v) : b.dataset.v;
    tbRpSetPref(k, v); draw();
    if (k === 'vol') tbRpBeep();
    if (k === 'awake') tbRpAwakeSync();
    if (k === 'units') { Object.values(TBR.s).forEach((st) => { if (st.view === 'cook' && st.id && st.host && st.host.isConnected) tbRpRescale(st, st.servings); }); }
  });
  draw();
}
function tbRpInput(e) {
  if (e.target.id !== 'rp-q') return;
  const st = e.currentTarget._rpst; if (!st) return; st.q = e.target.value;
  clearTimeout(st.qt); st.qt = setTimeout(() => tbRpLoadPick(st), 250);
}

// ── the Recipe tile ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Big enough (three cells wide, two high), the tile shows the cooking view in place. Otherwise, while rearranging, and on a phone, it is a plain tile with the recipe's name and where you are in it; a tap opens the
// same view on the whole screen. The view's element is kept for as long as the page is open: the grid is drawn again whenever anything on it changes, and each time the element is put back into the tile's slot with
// its scroll places, so a clock ticking on the same page never takes you back to the top of the steps.
const tbRcInline = (tile) => !tbPhone() && !TB.edit && tile.w >= 3 && tile.h >= 2;
function tbRcSummary(st) {
  if (st.view === 'cook' && st.r) {
    const steps = st.r.steps || [], n = steps.length, at = Math.min(st.done.length + 1, n);
    const live = Object.entries(st.timers || {}).map(([k, t]) => ({ k, left: tbRpLeft(t), ring: t.ringing })).sort((a, b) => a.left - b.left)[0];
    const t = live ? (live.ring || !live.left ? ' · Time is up!' : ' · ' + tbClock(live.left)) : '';
    return { label: st.r.title || 'Recipe', state: (n && st.done.length >= n ? 'All done' : n ? 'Step ' + at + ' of ' + n : 'Ready') + t };
  }
  return { label: '', state: 'Tap to cook' };
}
TB_CARD_EXTRA.recipe = {
  view(tile, base) {
    const label = tile.label || 'Recipe', icon = tile.icon || 'meal';
    if (tbRcInline(tile)) return { ...base, label, icon, rc: true, still: true };
    const st = tbRpTileState(tile), sum = tbRcSummary(st);
    return { ...base, label: tile.label || sum.label || label, icon, state: sum.state, rcsum: tile.id, defColor: 'green', still: tile.tap === 'none' };
  },
  open: (tile) => { const st = tbRpTileState(tile); tbRpEnsure(st); tbRpFull(st); },
};
// The element of a tile's view, made when it is first needed (and its recipe opened, as a page does when it first shows).
function tbRpEnsure(st) {
  if (st.host) return;
  st.host = document.createElement('div'); st.host.className = 'tb-rp';
  tbRpWire(st); tbRpDraw(st);
  if (!st.booted) { st.booted = true; tbRpBoot(st); }
}
// After the grid is drawn: each Recipe tile that shows its view in place gets its element back in the slot, with the scroll places it had.
const TB_RC_SCROLL = ['.rp-ing', '.rp-steps', '.rp-pick'];
function tbRcStash() {
  Object.values(TBR.s).forEach((st) => { if (st.kind === 'tile' && st.host && st.host.isConnected && !st.full) st._sc = TB_RC_SCROLL.map((q) => (st.host.querySelector(q) || {}).scrollTop || 0); });
}
function tbRcMount(grid) {
  grid.querySelectorAll('[data-rcslot]').forEach((slot) => {
    const tile = tbTileById(slot.dataset.rcslot); if (!tile) return;
    const st = tbRpTileState(tile);
    if (st.full) { slot.innerHTML = '<div class="rc-note">Open on the whole screen</div>'; return; }
    tbRpEnsure(st);
    if (st.host.parentNode !== slot) {
      slot.appendChild(st.host);
      tbRpFit(st);
      TB_RC_SCROLL.forEach((q, i) => { const el = st.host.querySelector(q); if (el && st._sc) el.scrollTop = st._sc[i] || 0; });
      if (typeof ResizeObserver !== 'undefined' && !st.ro) { st.ro = new ResizeObserver(() => tbRpFit(st)); st.ro.observe(st.host); }
    }
  });
}
// The whole screen: the same element moved into a layer over the page, and back into the tile when it is closed.
function tbRpFull(st) {
  if (st.full || !tbEl('tb-overlays')) return;
  tbRpEnsure(st);
  const ov = document.createElement('div'); ov.className = 'tb-rpfull';
  tbEl('tb-overlays').appendChild(ov);
  st.full = ov; st.host.classList.add('ov'); ov.appendChild(st.host);
  tbRpFit(st); tbRpDraw(st); tbRpTickNow(); tbRedraw();
}
function tbRpUnfull(st) {
  const ov = st.full; if (!ov) return;
  st.full = null; st.host.classList.remove('ov'); st.host.remove(); ov.remove();
  tbRpDraw(st); tbLastGrid = ''; tbRedraw();
}
