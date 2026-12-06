// The /tablet web app, part 11: the Game Hub tile. The same views and options as the Game Hub widget on the wall display (live game card, scoreboard, next game, schedule, results, the family
// pick'em), drawn by the shared js/shared/gamehub-render.js from the same data (GET /api/scores/hub, GET /api/scores/pickem). The tile keeps its options in card_config (TM_GAMEHUB_OPTIONS in
// js/shared/tablet-model.js); tbGhOptions turns them into the widget's own names. A tile two cells or more in size shows the view itself, a one-cell tile shows the score or the next kickoff as a line
// of text, and a tap opens a sheet with all the views to look through. Needs 07-lists.js (tbCardSheet) and js/shared/pickem-ui.js.
'use strict';

const TB_GH = { hub: null, latest: null, pick: null, failed: false, at: 0, timer: null, busy: false, feed: ghFeed() };
const TB_GH_VIEWS = [['live', 'Game'], ['scoreboard', 'Scoreboard'], ['next', 'Next'], ['schedule', 'Schedule'], ['results', 'Results'], ['pickem', "Pick'em"]];
const tbGhTiles = () => (TB.layout ? tbTilesOf(TB.layout).filter((t) => t.kind === 'card' && t.ref === 'gamehub') : []);

// A tile's card_config as the options of the wall display widget. A blank value is the usual one; "off" turns a default-on detail off, "on" turns a default-off one on.
function tbGhOptions(tile, over) {
  const c = (tile && tile.card_config) || {}, off = (k) => c[k] === 'off';
  const w = {
    ghView: c.view || 'live', ghTeam: c.team || '', ghLeagues: c.league ? [c.league] : [], ghOnlyFollowed: c.only !== 'all', ghVisibility: 'always',
    ghCount: Number(c.count) || undefined, ghLingerMin: c.linger === undefined || c.linger === '' ? undefined : Number(c.linger), ghPickBoard: c.board === 'season' ? 'season' : 'week',
    ghRecord: !off('record'), ghRank: !off('rank'), ghVenue: !off('venue'), ghTv: !off('tv'), ghOdds: c.odds === 'on', ghLastPlay: !off('lastplay'), ghWinProb: !off('winprob'),
    ghGhost: !off('ghost'), ghColors: !off('colors'), ghUpdated: !off('updated'),
    ghAlert: c.alert || 'off', ghAlertSec: Number(c.alertsec) || undefined, ghAlertDelay: Number(c.delay) || 0, ghAlertSound: c.sound === 'on', ghRefreshSec: Number(c.refresh) || undefined,
  };
  return Object.assign(w, over || {});
}
const tbGhLive = () => { const h = TB_GH.latest || TB_GH.hub; return !!(h && h.leagues && Object.keys(h.leagues).some((k) => (h.leagues[k] || []).some((g) => g.state === 'in' && g.followed))); };
// how often to ask while a followed game is on: the smallest wish of the tiles here (never under 10 s), else the household setting
function tbGhLiveMs() {
  const own = tbGhTiles().map((t) => Number((t.card_config || {}).refresh)).filter((n) => n >= 10);
  return (own.length ? Math.min(...own) : (TB_GH.latest && TB_GH.latest.liveSec) || 20) * 1000;
}
// what the tiles show: the newest answer that is at least the TV wait old; a score or a final that appears in it is announced
function tbGhApply() {
  const now = Date.now(), ws = tbGhTiles().map((t) => tbGhOptions(t)), r = TB_GH.feed.advance(Math.max(0, ...ws.map((w) => w.ghAlertDelay || 0)), now);
  if (!r.changed) return;
  TB_GH.hub = r.hub;
  if (r.events.length) { ghAlertFire(r.events, ws, now); setTimeout(tbRedraw, Math.max(0, ...ws.map((w) => ghAlertMs(w))) + 900); }
  tbRedraw();
}

// The data: one request for every Game Hub tile on the tablet, asked again every 20 seconds while a followed game is on and about once a minute otherwise.
async function tbGhRefresh(force) {
  const tiles = tbGhTiles();
  if (!tiles.length && !force) return;
  if (TB_GH.busy || (!force && Date.now() - TB_GH.at < (tbGhLive() ? tbGhLiveMs() - 2000 : 50000))) return;
  TB_GH.busy = true;
  try {
    const want = [...new Set(tiles.map((t) => (t.card_config || {}).league).filter(Boolean))];
    const r = await tbApi('/api/scores/hub' + (want.length ? '?leagues=' + encodeURIComponent(want.join(',')) : ''));
    if (tbOk(r) && r.leagues) { TB_GH.latest = r; TB_GH.feed.push(r, Date.now()); TB_GH.failed = false; TB_GH.at = Date.now(); tbGhApply(); } else TB_GH.failed = true;
    if (tiles.some((t) => (t.card_config || {}).view === 'pickem')) { const p = await tbApi('/api/scores/pickem'); if (tbOk(p)) TB_GH.pick = p; }
  } catch { TB_GH.failed = true; }
  TB_GH.busy = false;
  if (!TB_GH.timer) { setInterval(tbGhApply, 2000); TB_GH.timer = setTimeout(function again() { if (!document.hidden && tbGhTiles().length && tbGhLive()) tbGhRefresh(true).then(() => { if (TB.openSheet && TB.openSheet.alive() && TB.openSheet.topics.includes('scores')) TB.openSheet.refresh(); }); TB_GH.timer = setTimeout(again, tbGhLiveMs()); }, tbGhLiveMs()); }
}

// What a one-cell tile says: the score of the game that is on or just finished, else when the next one starts.
function tbGhSummary(hub, w, now) {
  const games = ghFollowedGames(hub, w.ghTeam || ''), g = ghPickGame(games, w, now) || (((hub.teams || [])[0] || {}).next) || null;
  if (!hub.followed || !hub.followed.length) return 'Follow teams in Settings';
  if (!g) return 'No game found';
  const [L, R] = ghLR(g), ab = (t) => t.abbr || t.short || '?';
  if (g.state === 'pre') return ab(L) + (g.homeFirst ? ' v ' : ' at ') + ab(R) + ' · ' + ghWhen(g, now);
  return ab(L) + ' ' + (L.score == null ? '' : L.score) + '–' + (R.score == null ? '' : R.score) + ' ' + ab(R) + (g.state === 'in' ? ' · ' + (g.detail || 'Live') : ' · Final');
}
function tbGhTileBody(tile) {
  const hub = TB_GH.hub, now = Date.now(), w = tbGhOptions(tile);
  if (w.ghView === 'pickem') return ghBody(hub, w, now, TB_GH.pick, TB_GH.failed);
  return ghBody(hub, w, now, null, false, ghFollowedGames(hub, w.ghTeam || '')) + ghStamp(hub, w);
}

TB_CARD_EXTRA.gamehub = {
  live: 'scores',
  refresh: () => tbGhRefresh(false),
  view(tile, base, wait) {
    const label = tile.label || 'Game Hub', icon = tile.icon || 'ball';
    if (!TB_GH.hub) return TB_GH.failed ? { ...base, label, icon, state: 'Could not load scores', still: true } : wait(label, icon);
    const hub = TB_GH.hub;
    if (hub.enabled === false) return { ...base, label, icon, state: 'Turn on Game Hub in Settings', still: true };
    const v = { ...base, label, icon, defColor: 'blue', still: tile.tap === 'none', on: false };
    if (tile.w * tile.h < 2) return { ...v, state: tbGhSummary(hub, tbGhOptions(tile), Date.now()), live: tbGhLive() };
    v.gh = tbGhTileBody(tile);
    return v;
  },
  open: (tile) => tbGhSheet(tile),
};

// The sheet: every view, one tap apart, with the tile's own options as the starting point. The pick'em view is the real one (tap a team to pick) and the others are the tile's drawing, larger.
function tbGhSheet(tile) {
  const mine = tbGhOptions(tile);
  let view = mine.ghView, team = mine.ghTeam, pk = null;
  const sh = tbCardSheet(tile.label || 'Game Hub', ['scores'], () => { tbGhRefresh(true).then(draw); });
  sh.box.querySelector('.tb-sheet').classList.add('tb-ghsheet');
  sh.body.innerHTML = '<div class="tb-segs" data-ghv></div><div data-ght></div><div class="w-gamehub tb-ghbody" data-ghb></div>';
  const bar = sh.body.querySelector('[data-ghv]'), tsel = sh.body.querySelector('[data-ght]'), out = sh.body.querySelector('[data-ghb]');
  function draw() {
    if (!sh.alive()) return;
    bar.innerHTML = TB_GH_VIEWS.map(([v, l]) => `<button type="button" class="tb-seg${v === view ? ' on' : ''}" data-gv="${v}">${tbEsc(l)}</button>`).join('');
    const hub = TB_GH.hub, teams = (hub && hub.followed) || [];
    tsel.innerHTML = teams.length > 1 && ['live', 'next', 'schedule', 'results'].includes(view)
      ? `<select class="tb-input" data-gt aria-label="Which team"><option value="">All the teams I follow</option>${teams.map((t) => { const k = t.league + ':' + t.id; return `<option value="${tbEsc(k)}"${k === team ? ' selected' : ''}>${tbEsc(t.name)}</option>`; }).join('')}</select>` : '';
    if (view === 'pickem') {
      if (pk) { pk.refresh(); return; }
      out.innerHTML = '<div class="tb-ghpk"></div>';
      try { pk = PickemUI.mount(out.querySelector('.tb-ghpk'), { api: (p, init) => tbApi(p, init), toast: tbToast }); } catch { out.innerHTML = '<p class="tb-empty">The pick\'em could not open.</p>'; }
      return;
    }
    pk = null;
    if (!hub) { out.innerHTML = `<div class="no-data gh-none"><span>${TB_GH.failed ? 'Could not load scores' : 'Loading scores…'}</span></div>`; return; }
    if (hub.enabled === false) { out.innerHTML = '<div class="no-data gh-none"><span>Turn on Game Hub in Settings</span></div>'; return; }
    const w = tbGhOptions(tile, { ghView: view, ghTeam: team, ghCount: Math.max(Number(mine.ghCount) || 0, 8) }), now = Date.now();
    out.style.setProperty('--gh-font', '19px');
    out.innerHTML = ghBody(hub, w, now, null, false, ghFollowedGames(hub, team || '')) + ghStamp(hub, w);
  }
  sh.body.addEventListener('click', (e) => { const b = e.target.closest('[data-gv]'); if (b) { view = b.dataset.gv; draw(); } });
  sh.body.addEventListener('change', (e) => { const s = e.target.closest('[data-gt]'); if (s) { team = s.value; draw(); } });
  draw();
  tbGhRefresh(true).then(draw);
}

// This is the last tablet script. On a slow load the page can finish starting (first answers in, tiles drawn) before this file ran, and a Game Hub tile then draws as "Not available" until the next
// refresh; when that has happened, fetch and draw the Game Hub tiles now.
if (typeof TB !== 'undefined' && TB.layout && tbGhTiles().length) tbGhRefresh(false).then(tbRedraw);
