// Game Hub widget: live scores and schedules for the teams the household follows (Settings > Game Hub). One widget, several views:
//   live (the game card), scoreboard (one row per game), next (what is coming up), schedule (the next games), results (final scores), pickem (the family's picks and standings).
// Data: GET /api/scores/hub (src/scores.js; ESPN's public scoreboard, fetched and cached by the server, never by the screen itself). Logos are only shown when this device
// has downloaded them (Settings > Game Hub); otherwise each team is its color plus its abbreviation.
//   ghView         live | scoreboard | next | schedule | results | pickem            (default live)
//   ghVisibility   today | live | always: when to show anything at all              (default today = only on a day a followed team plays)
//   ghLeadMin      show this many minutes before kickoff                              (default 120)    ghLingerMin  keep the final up this many minutes   (default 30)
//   ghTeams        ["league:id", ...] to watch only those teams (ghTeam is the older single one), empty = all followed     ghLeagues    leagues to watch too: any game in them counts, and they fill the scoreboard
//   ghCount        rows in scoreboard / schedule / results                            (default 6)      ghOnlyFollowed  scoreboard shows followed teams only
//   ghRecord ghRank ghVenue ghTv ghOdds ghLastPlay ghWinProb ghGhost ghColors ghUpdated  on/off details (odds are off unless switched on)
//   ghPickBoard    week | season   which standings the pick'em view shows           ghFontPx     text size (default 20)
//   ghAlert        off | flash | banner | full: how a score by a followed team (or the final) is announced   (default off)
//   ghAlertSec     seconds it stays up (default 8)    ghAlertDelay  seconds the whole widget runs behind the server, so the wall does not give a play away before the TV (default 0)    ghAlertSound  a short chime
//   (the editor's preview can also be opened with ?ghsample=1 to show a made-up game; see ghSampleOn)
//   rotHold        true =in a rotation, stay on this widget from the lead time before a game until the linger time after the final (js/display/14-widget-rotation.js)
//   ghFit          false = do not shrink the live card's text when the box is too short for it (default: shrink)    ghTapCycle  false = a tap on the card does not move on to the next game (default on)
//   ghRefreshSec   how often this screen asks while a followed game is on: 10 | 20 | 30 | 60 (default: the household setting in Settings > Game Hub, 20)
// The drawing itself (every view, card and row) is js/shared/gamehub-render.js, which the tablet tile uses too.
const GH_IDLE_MS = 2 * 60 * 1000, GH_TICK_MS = 30 * 1000;
let _ghFetching = false, _ghTimer = null, _ghTick = null, _ghAdv = null, _ghLatest = null;
const _ghFeed = ghFeed();
// "Preview with a sample game" (Layout editor > a Game Hub widget): the editor's live preview opens this page with ?ghsample=1, and the widget shows a made-up game from /api/scores/sample.
// It only ever works inside that preview (the page carries the "preview" class), so a wall display, whatever its address says, always shows the real scores.
function ghSampleOn() {
  try { return new URLSearchParams(location.search).get('ghsample') === '1' && document.documentElement.classList.contains('preview'); } catch (e) { return false; }
}
// how often to ask while a followed game is on: the smallest wish of the widgets here (never under 10 s), else what the household chose in Settings
function ghLiveMs() {
  const own = ghWidgets().map((w) => Number(w.ghRefreshSec)).filter((n) => n >= 10);
  return (own.length ? Math.min(...own) : (_ghLatest && _ghLatest.liveSec) || 20) * 1000;
}
// the wall runs this many seconds behind the server when a widget asks for it ("wait for the TV"); announcements follow what is shown
function ghApply() {
  const now = Date.now(), ws = ghWidgets(), delay = Math.max(0, ...ws.map((w) => Number(w.ghAlertDelay) || 0));
  const r = _ghFeed.advance(delay, now);
  if (!r.changed) return;
  state.gameHub = r.hub;
  if (r.events.length) { ghAlertFire(r.events, ws, now); setTimeout(ghRerenderAll, Math.max(0, ...ws.map((w) => ghAlertMs(w))) + 900); }
  ghRerenderAll();
}

const ghWidgets = () => (state.layout || []).filter((w) => w && w.type === 'gamehub');
// is a game on for this widget right now: from its lead time before the start, through the game, to its linger time after the final (the rotation's "stay on this" uses it)
function ghWidgetGameOn(w, now) {
  const hub = state.gameHub;
  if (!hub || !hub.enabled) return false;
  return ghShouldShow({ ...w, ghVisibility: 'live' }, ghWatchedGames(hub, w), now || Date.now());
}
function ghRerenderAll() { ghWidgets().forEach((w) => { try { rerenderSingleWidget(w.id); } catch (e) { /* not on screen */ } }); }

function ghLeagueWant() {
  const s = new Set();
  ghWidgets().forEach((w) => (Array.isArray(w.ghLeagues) ? w.ghLeagues : []).forEach((k) => s.add(k)));
  return [...s];
}
function ghAnyLive() {
  const hub = _ghLatest || state.gameHub;
  if (!hub || !hub.leagues) return false;
  return Object.keys(hub.leagues).some((k) => (hub.leagues[k] || []).some((g) => g.state === 'in' && g.followed));
}
async function fetchGameHub() {
  if (_ghFetching) return;
  _ghFetching = true;
  try {
    const want = ghLeagueWant();
    if (ghSampleOn()) {          // the layout editor's preview: a made-up game, never fed into the real one (see ghSampleOn)
      const s = await fetch('/api/scores/sample');
      if (s.ok) { _ghLatest = await s.json(); state.gameHub = _ghLatest; state.gameHubAt = Date.now(); state.gameHubFailed = false; } else state.gameHubFailed = true;
      _ghFetching = false;
      ghRerenderAll();
      clearTimeout(_ghTimer);
      _ghTimer = setTimeout(fetchGameHub, GH_IDLE_MS);
      return;
    }
    const r = await fetch('/api/scores/hub' + (want.length ? '?leagues=' + encodeURIComponent(want.join(',')) : ''));
    if (r.ok) { _ghLatest = await r.json(); _ghFeed.push(_ghLatest, Date.now()); state.gameHubAt = Date.now(); state.gameHubFailed = false; ghApply(); } else state.gameHubFailed = true;
    if (ghWidgets().some((w) => w.ghView === 'pickem')) {
      const p = await fetch('/api/scores/pickem');
      if (p.ok) state.gamePick = await p.json();
    }
  } catch (e) { state.gameHubFailed = true; }
  _ghFetching = false;
  ghRerenderAll();
  clearTimeout(_ghTimer);
  _ghTimer = setTimeout(fetchGameHub, ghAnyLive() ? ghLiveMs() : GH_IDLE_MS);
}
// Tap the live card to move on to the next game when several followed games are on (or about to start). Not while editing the layout, and off with ghTapCycle = false.
let _ghTapWired = false;
function ghWireTaps() {
  if (_ghTapWired) return;
  _ghTapWired = true;
  document.addEventListener('click', (e) => {
    const card = e.target && e.target.closest ? e.target.closest('.w-gamehub .gh-card') : null;
    if (!card || (typeof editModeActive !== 'undefined' && editModeActive)) return;
    const el = card.closest('.widget[data-widget-id]');
    const w = el && ghWidgets().find((x) => String(x.id) === String(el.dataset.widgetId));
    const hub = state.gameHub;
    if (!w || !hub || (w.ghView || 'live') !== 'live' || w.ghTapCycle === false) return;
    if (ghCardGames(ghWatchedGames(hub, w), w, Date.now()).length < 2) return;
    state.ghStep = state.ghStep || {};
    state.ghStep[w.id] = (state.ghStep[w.id] || 0) + 1;
    rerenderSingleWidget(w.id);
  });
}
// The estimate above is only a first guess (a long last play wraps onto a second line, a team name can wrap): so right after a card is drawn it is measured, and while its content is
// taller than the card the text is made smaller. Runs before the next paint (one frame after the draw), once however many widgets were drawn.
let _ghFitQueued = false, _ghFitBound = false;
function ghFitCards() {
  _ghFitQueued = false;
  document.querySelectorAll('.w-gamehub.gh-fit .gh-card').forEach((card) => {
    card.style.fontSize = '';
    for (let i = 0; i < 4 && card.clientHeight > 0 && card.scrollHeight > card.clientHeight + 1; i++) {
      const px = parseFloat(getComputedStyle(card).fontSize);
      if (!(px > 5)) break;                                   // never smaller than 5 px: past that the box is simply too small
      card.style.fontSize = (px * (card.clientHeight / card.scrollHeight) * 0.97).toFixed(2) + 'px';
    }
  });
}
function ghQueueFit() {
  if (!_ghFitBound) {
    _ghFitBound = true; window.addEventListener('resize', ghQueueFit);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', ghQueueFit);      // measured in the stand-in font, the card is too tall once the real one is there
  }
  if (_ghFitQueued) return;
  _ghFitQueued = true;
  requestAnimationFrame(ghFitCards);
}
function ghEnsure() {
  ghWireTaps();
  if (!_ghAdv) _ghAdv = setInterval(ghApply, 2000);
  if (!_ghTick) _ghTick = setInterval(() => { if (state.gameHub && ghWidgets().length) ghRerenderAll(); }, GH_TICK_MS);   // kickoff and linger times pass without a new fetch
  if (!state.gameHub && !_ghFetching && !state.gameHubFailed) fetchGameHub();
  else if (!_ghTimer && !_ghFetching) _ghTimer = setTimeout(fetchGameHub, GH_IDLE_MS);
}


function ghEmpty(w, text) {
  if (typeof editModeActive !== 'undefined' && editModeActive) return '<div class="w-gamehub gh-placeholder"><span>Game Hub: shows here when a followed team plays</span></div>';
  return '<div class="w-gamehub gh-empty" aria-hidden="true"></div>';
}

function renderGameHub(widget) {
  const sample = ghSampleOn();
  // in the sample preview the widget shows its own look (view, details, size) on the made-up game, whatever teams, leagues or timing it is set to
  const w0 = sample ? { ...(widget || {}), ghTeams: undefined, ghTeam: undefined, ghLeagues: undefined, ghVisibility: 'always' } : (widget || {});
  // taps on the card (see ghWireTaps) move it on to the next game when several are on; the count is kept here, never in the saved layout
  const tapped = (state.ghStep || {})[w0.id] || 0;
  const w = tapped ? { ...w0, ghStep: tapped } : w0;
  ghEnsure();
  const fontPx = w.ghFontPx || 20;
  const style = '--gh-font:calc(' + fontPx + 'px * var(--ui-scale,1))';
  const hub = state.gameHub;
  // wrap(inner, cls, need): need is how tall (in text heights) the live card wants to be; when the widget's box is shorter than that the card's text shrinks to fit (08-gamehub.css, .gh-fit),
  // so a card made small in the layout editor shows all of itself instead of losing its bottom half. Off with ghFit = false; it never makes text bigger than the size chosen.
  const wrap = (inner, cls, need) => '<div class="w-gamehub ' + (cls || '') + (need ? ' gh-fit' : '') + '" style="' + style + (need ? ';--gh-need:' + need : '') + '">' + (sample ? '<span class="gh-sample">Sample game</span>' : '') + inner + '</div>';
  if (!hub) return wrap('<div class="no-data gh-none"><span>' + (state.gameHubFailed ? 'Could not load scores' : 'Loading scores…') + '</span></div>');
  if (!hub.enabled) return ghEmpty(w);
  const now = Date.now();
  const view = w.ghView || 'live';
  if (view === 'pickem') return wrap(ghBody(hub, w, now, state.gamePick, state.gameHubFailed));
  if (!(hub.followed || []).length && view !== 'scoreboard') return wrap(ghBody(hub, w, now));
  const mine = ghWatchedGames(hub, w);
  if (!ghShouldShow(w, mine, now)) return ghEmpty(w);
  const need = view === 'live' && w.ghFit !== false ? ghCardNeed(ghPickGame(mine, w, now) || (((hub.teams || [])[0] || {}).next) || null, w) : 0;
  if (need) ghQueueFit();
  return wrap(ghBody(hub, w, now, null, false, mine) + ghStamp(hub, w, now, { failed: state.gameHubFailed, fetchedAt: state.gameHubAt }), '', need);
}
// How tall the live card is, in text heights, for the parts that are switched on (measured on the real card: 11.5 with everything optional off, plus 1.6 for the last play and 1.4 for the
// win bar while the game is on, plus 2.2 for the venue / TV / odds line). A game that has not started or is over has no situation line, last play or win bar.
function ghCardNeed(g, w) {
  if (!g) return 0;
  const live = g.state === 'in';
  let n = live ? 11.5 : 9.5;
  if (live && ghOn(w.ghLastPlay, true)) n += 1.6;
  if (live && ghOn(w.ghWinProb, true)) n += 1.4;
  if (ghOn(w.ghVenue, true) || ghOn(w.ghTv, true) || ghOn(w.ghOdds, false)) n += 2.2;
  return n;
}
