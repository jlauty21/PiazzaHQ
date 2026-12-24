// Game Hub drawing, shared by the wall display widget (js/display/18-gamehub-widget.js) and the tablet tile (js/tablet/11-gamehub.js), so both show the same views from the same options.
// Pure: every function takes the data (GET /api/scores/hub, GET /api/scores/pickem) and the options and returns HTML. The page does the fetching and the placing.
// The options are the widget's names: ghView ghTeam ghLeagues ghCount ghOnlyFollowed ghRecord ghRank ghVenue ghTv ghOdds ghLastPlay ghWinProb ghGhost ghColors ghPickBoard (see the top of the widget file);
// a tablet tile keeps the same options in its card_config and turns them into these with tbGhOptions.
// ---- small helpers ----
const ghEsc = (s) => (s === undefined || s === null ? '' : String(s)).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ghOn = (v, dflt) => (v === undefined || v === null ? dflt : !!v);
const ghT = (s) => (window.i18n && i18n.t ? i18n.t(s) : s);
const ghLoc = () => (window.i18n && i18n.lang) || undefined;
function ghHm(d) { return d.toLocaleTimeString(ghLoc(), { hour: 'numeric', minute: '2-digit', hour12: typeof use24Hour === 'function' ? !use24Hour() : undefined }); }
function ghDayDiff(ms, now) {
  const d = new Date(ms), n = new Date(now);
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), b = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.round((a - b) / 86400000);
}
function ghDayLabel(ms, now) {
  const diff = ghDayDiff(ms, now);
  if (diff === 0) return ghT('Today');
  if (diff === 1) return ghT('Tomorrow');
  if (diff === -1) return ghT('Yesterday');
  return new Date(ms).toLocaleDateString(ghLoc(), diff > 0 && diff < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' });
}
function ghWhen(g, now) {
  const ms = Date.parse(g.start);
  if (!Number.isFinite(ms)) return '';
  return ghDayLabel(ms, now) + ' · ' + ghHm(new Date(ms));
}
function ghCountdown(ms, now) {
  const m = Math.round((ms - now) / 60000);
  if (m <= 0) return '';
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const d = Math.floor(h / 24);
  return d + ' d' + (h % 24 ? ' ' + (h % 24) + ' h' : '');
}
const ghColor = (t) => (t && (t.color || t.alt)) || '#7a8699';
function ghLogo(t, cls) {
  if (t && t.logoLocal) return '<img class="gh-logo ' + (cls || '') + '" src="' + ghEsc(t.logoLocal) + '" alt="">';
  return '<span class="gh-badge ' + (cls || '') + '" style="background:' + ghColor(t) + '">' + ghEsc((t && (t.abbr || t.short)) || '?') + '</span>';
}

// the teams a widget is limited to, as "league:id": ghTeams (several), or the older single ghTeam; empty = every team the household follows
function ghTeamList(w) {
  if (Array.isArray(w.ghTeams) && w.ghTeams.length) return w.ghTeams.map(String);
  return w.ghTeam ? [String(w.ghTeam)] : [];
}
// every game that involves a followed team, from both the day's scoreboards and the team schedules (the scoreboard copy wins: it is the live one). `only` is one "league:id", a list of them, or empty for all
function ghFollowedGames(hub, only) {
  const set = (Array.isArray(only) ? only : only ? [only] : []).map(String);
  const byId = new Map();
  for (const t of hub.teams || []) {
    if (set.length && !set.includes(t.league + ':' + t.id)) continue;
    for (const g of [...(t.recent || []), ...(t.upcoming || [])]) byId.set(g.id, g);
    if (t.next) byId.set(t.next.id, t.next);
  }
  for (const k of Object.keys(hub.leagues || {})) for (const g of hub.leagues[k] || []) {
    if (!g.followed) continue;
    if (set.length && !set.some((k) => { const [lg, id] = k.split(':'); return (lg === g.league || g.homeFirst) && (g.home.id === id || g.away.id === id); })) continue;
    byId.set(g.id, g);
  }
  return [...byId.values()];
}
const GH_LEN = { football: 210, basketball: 150, baseball: 180, hockey: 155, soccer: 120, rugby: 105, afl: 150 };
// soccer, rugby and Australian rules list the home side first ("Arsenal v Chelsea"); the American sports list the away side first. Left and right of a card or a row.
function ghLR(g) { return g.homeFirst ? [g.home, g.away] : [g.away, g.home]; }
const ghDecided = (g) => !!(g.home.winner || g.away.winner);
function ghFinishedAt(g) { return g.finalSeenAt || (Date.parse(g.start) + (GH_LEN[g.kind] || 180) * 60000); }

// the games a card can show, in the order it prefers them: the ones in progress, else the ones that just finished, else the ones still to start
function ghCardGames(games, w, now) {
  const lingerMs = (w.ghLingerMin === undefined ? 30 : Number(w.ghLingerMin)) * 60000;
  const live = games.filter((g) => g.state === 'in').sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (live.length) return live;
  const fresh = games.filter((g) => g.state === 'post' && now - ghFinishedAt(g) <= lingerMs).sort((a, b) => ghFinishedAt(b) - ghFinishedAt(a));
  if (fresh.length) return fresh;
  return games.filter((g) => g.state === 'pre').sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
// the game to put on a card: the first of those, or the one a tap on the card moved on to (w.ghStep, the number of taps; see the display widget)
function ghPickGame(games, w, now) {
  const list = ghCardGames(games, w, now);
  return list.length ? list[(Number(w.ghStep) || 0) % list.length] : null;
}
// should anything be on screen right now?
function ghShouldShow(w, games, now) {
  const mode = w.ghVisibility || 'today';
  if (mode === 'always') return true;
  const lead = (w.ghLeadMin === undefined ? 120 : Number(w.ghLeadMin)) * 60000;
  const linger = (w.ghLingerMin === undefined ? 30 : Number(w.ghLingerMin)) * 60000;
  return games.some((g) => {
    if (g.state === 'in') return true;
    const start = Date.parse(g.start);
    if (g.state === 'pre') {
      if (!Number.isFinite(start)) return false;
      if (start - now <= lead && now - start < 4 * 3600000) return true;
      return mode === 'today' && ghDayDiff(start, now) === 0;
    }
    return g.state === 'post' && now - ghFinishedAt(g) <= linger;
  });
}

// ---- pieces of a game card ----
function ghStatus(g, now) {
  if (g.state === 'in') return '<span class="gh-live">LIVE</span> <span class="gh-detail">' + ghEsc(g.detail) + '</span>';
  if (g.state === 'post') return '<span class="gh-final">' + ghEsc(/final/i.test(g.detail) ? g.detail : 'Final') + '</span>';
  if (g.postponed) return '<span class="gh-final">' + ghEsc(g.detail || 'Postponed') + '</span>';
  const ms = Date.parse(g.start), c = Number.isFinite(ms) ? ghCountdown(ms, now) : '';
  return '<span class="gh-when">' + ghEsc(ghWhen(g, now)) + '</span>' + (c ? ' <span class="gh-count">· <span>in</span> ' + ghEsc(c) + '</span>' : '');
}
function ghDiamond(s) {
  const on = (b) => (b ? 'on' : '');
  return '<svg class="gh-diamond" viewBox="0 0 40 40" aria-hidden="true"><rect class="' + on(s.onSecond) + '" x="15" y="3" width="10" height="10" transform="rotate(45 20 8)"/>'
    + '<rect class="' + on(s.onThird) + '" x="3" y="15" width="10" height="10" transform="rotate(45 8 20)"/><rect class="' + on(s.onFirst) + '" x="27" y="15" width="10" height="10" transform="rotate(45 32 20)"/></svg>';
}
function ghSituation(g, w) {
  const s = g.situation;
  if (!s || g.state !== 'in') return '';
  let line = '';
  if (g.kind === 'football') {
    if (s.downDistance) line += '<span class="gh-dd' + (s.redZone ? ' red' : '') + '">' + ghEsc(s.downDistance) + '</span>';
    if (s.possessionText) line += ' <span class="gh-poss">' + ghEsc(s.possessionText) + '</span>';
    if (s.redZone) line += ' <span class="gh-rz"><span>Red zone</span></span>';
  } else if (g.kind === 'baseball') {
    line += ghDiamond(s) + '<span class="gh-count-line">' + ghEsc((s.balls || 0) + '-' + (s.strikes || 0)) + ' · ' + ghEsc(s.outs || 0) + ' <span>out</span></span>';
  }
  return line ? '<div class="gh-sit">' + line + '</div>' : '';
}
function ghWinBar(g) {
  const s = g.situation;
  if (!s || s.homeWin === undefined || s.homeWin === null || s.awayWin === null) return '';
  let h = Number(s.homeWin), a = Number(s.awayWin);
  if (!Number.isFinite(h) || !Number.isFinite(a)) return '';
  if (h <= 1 && a <= 1 && h + a > 0.5) { h *= 100; a *= 100; }
  const [L, R] = ghLR(g), lv = g.homeFirst ? h : a, rv = g.homeFirst ? a : h;
  const tot = lv + rv || 100, ap = Math.round((lv / tot) * 100);
  return '<div class="gh-win" title="Win probability"><span class="gh-win-a" style="width:' + ap + '%;background:' + ghColor(L) + '"></span><span class="gh-win-h" style="width:' + (100 - ap) + '%;background:' + ghColor(R) + '"></span>'
    + '<span class="gh-win-n a">' + ap + '%</span><span class="gh-win-n h">' + (100 - ap) + '%</span></div>';
}
function ghSide(t, g, w) {
  const poss = g.situation && g.situation.possession === t.id && g.state === 'in';
  const showScore = g.state !== 'pre' && t.score !== null && t.score !== undefined, pop = ghPopAge(g, t, w);
  const rank = ghOn(w.ghRank, true) && t.rank ? '<span class="gh-rank">' + t.rank + '</span> ' : '';
  return '<div class="gh-side' + (t.winner && g.state === 'post' ? ' won' : '') + (g.state === 'post' && ghDecided(g) && !t.winner ? ' lost' : '') + '">'
    + (ghOn(w.ghGhost, true) && t.logoLocal ? '<img class="gh-ghost" src="' + ghEsc(t.logoLocal) + '" alt="">' : '')
    + ghLogo(t, 'big')
    + '<div class="gh-tname">' + rank + ghEsc(t.short || t.name) + (poss ? ' <span class="gh-ball" title="Has the ball">●</span>' : '') + '</div>'
    + (ghOn(w.ghRecord, true) && t.record ? '<div class="gh-rec">' + ghEsc(t.record) + '</div>' : '')
    + (showScore ? '<div class="gh-score' + (pop >= 0 ? ' pop" style="--fc:' + ghEsc(ghAlertNow(w).color) + ';' + ghDelay(pop) : '') + '">' + ghEsc(t.score) + '</div>' : '') + '</div>';
}
function ghFooter(g, w) {
  const bits = [];
  if (ghOn(w.ghVenue, true) && g.venue) bits.push(ghEsc(g.venue) + (g.city ? ', ' + ghEsc(g.city) : ''));
  if (ghOn(w.ghTv, true) && g.tv) bits.push(ghEsc(g.tv));
  if (ghOn(w.ghOdds, false) && g.odds && g.odds.line) bits.push(ghEsc(g.odds.line) + (g.odds.overUnder ? ' · <span>O/U</span> ' + ghEsc(g.odds.overUnder) : ''));
  if (g.series) bits.push(ghEsc(g.series));
  else if (g.note) bits.push(ghEsc(g.note));
  return bits.length ? '<div class="gh-foot">' + bits.join(' <i>•</i> ') + '</div>' : '';
}
function ghCard(g, w, now) {
  const lastPlay = ghOn(w.ghLastPlay, true) && g.state === 'in' && g.situation && g.situation.lastPlay ? '<div class="gh-last">' + ghEsc(g.situation.lastPlay) + '</div>' : '';
  const bar = ghOn(w.ghWinProb, true) && g.state === 'in' ? ghWinBar(g) : '';
  const [L, R] = ghLR(g);
  const colors = ghOn(w.ghColors, true) ? ' style="--gh-a:' + ghColor(L) + ';--gh-h:' + ghColor(R) + '"' : '';
  const fl = ghCardFlash(g, w);
  return '<div class="gh-card' + (g.state === 'in' ? ' live' : '') + fl[0] + '"' + (fl[1] && !colors ? ' style="' + fl[1] + '"' : colors ? colors.replace('"', '"' + fl[1]) : '') + '>'
    + '<div class="gh-head"><span class="gh-league">' + ghEsc(g.leagueName) + '</span><span class="gh-status">' + ghStatus(g, now) + '</span></div>'
    + '<div class="gh-sides">' + ghSide(L, g, w) + '<div class="gh-at">' + (g.state === 'pre' ? (g.homeFirst ? 'v' : '<span>at</span>') : '') + '</div>' + ghSide(R, g, w) + '</div>'
    + ghSituation(g, w) + bar + lastPlay + ghFooter(g, w) + '</div>';
}

// ---- the views ----
function ghRowTeam(t, g) {
  const sc = g.state !== 'pre' && t.score !== null && t.score !== undefined ? '<b class="gh-rs">' + ghEsc(t.score) + '</b>' : '';
  return '<span class="gh-rt' + (g.state === 'post' && t.winner ? ' won' : '') + '">' + ghLogo(t, 'sm') + '<span class="gh-ra">' + ghEsc(t.abbr || t.short) + '</span>' + sc + '</span>';
}
function ghRow(g, now) {
  const right = g.state === 'pre' ? ghEsc(ghWhen(g, now)) : g.state === 'in' ? '<span class="gh-live">' + ghEsc(g.detail) + '</span>' : ghEsc(/final/i.test(g.detail) ? g.detail : 'Final');
  const [L, R] = ghLR(g);
  return '<div class="gh-row' + (g.followed ? ' mine' : '') + (g.state === 'in' ? ' live' : '') + '">' + ghRowTeam(L, g) + '<span class="gh-rsep">' + (g.state === 'pre' ? (g.homeFirst ? 'v' : '@') : '–') + '</span>' + ghRowTeam(R, g) + '<span class="gh-rwhen">' + right + '</span></div>';
}
function ghViewScoreboard(hub, w, now) {
  const want = Array.isArray(w.ghLeagues) && w.ghLeagues.length ? w.ghLeagues
    : [...new Set([...(hub.followed || []).map((t) => t.league), ...Object.keys(hub.leagues || {}).filter((k) => (hub.leagues[k] || []).some((x) => x.followed))])];
  let games = [];
  for (const k of want) games = games.concat(hub.leagues[k] || []);
  if (ghOn(w.ghOnlyFollowed, true)) games = games.filter((g) => g.followed);
  const rank = (g) => (g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2);
  games.sort((a, b) => rank(a) - rank(b) || Date.parse(a.start) - Date.parse(b.start));
  games = games.slice(0, Number(w.ghCount) || 6);
  if (!games.length) return '<div class="no-data gh-none"><span>No games today</span></div>';
  return '<div class="gh-list">' + games.map((g) => ghRow(g, now)).join('') + '</div>';
}
function ghTeamsFor(hub, w) {
  const only = ghTeamList(w);
  return (hub.teams || []).filter((t) => !only.length || only.includes(t.league + ':' + t.id));
}
// every game a widget watches: its teams' games (every followed team's when none are picked) and every game in the leagues it has ticked. This decides when it shows and when it holds a rotation.
function ghWatchedGames(hub, w) {
  const byId = new Map();
  for (const g of ghFollowedGames(hub, ghTeamList(w))) byId.set(g.id, g);
  if (Array.isArray(w.ghLeagues)) for (const k of w.ghLeagues) for (const g of (hub.leagues || {})[k] || []) if (!byId.has(g.id)) byId.set(g.id, g);
  return [...byId.values()];
}
function ghViewNext(hub, w, now) {
  const teams = ghTeamsFor(hub, w);
  if (!teams.length) return '';
  return '<div class="gh-nexts">' + teams.slice(0, Number(w.ghCount) || 3).map((t) => {
    const g = t.next;
    if (!g) return '<div class="gh-next"><div class="gh-next-team">' + ghEsc(t.short || t.name) + '</div><div class="gh-none"><span>' + (t.bye ? 'Bye week' : 'No game scheduled') + '</span></div></div>';
    const mine = g.home.id === t.id ? g.home : g.away, opp = g.home.id === t.id ? g.away : g.home, home = g.home.id === t.id;
    const ms = Date.parse(g.start), c = Number.isFinite(ms) ? ghCountdown(ms, now) : '';
    return '<div class="gh-next">' + ghLogo(mine, 'big') + '<div class="gh-next-body"><div class="gh-next-team">' + ghEsc(t.short || t.name) + (ghOn(w.ghRecord, true) && t.record ? ' <small>' + ghEsc(t.record) + '</small>' : '') + '</div>'
      + '<div class="gh-next-vs"><span>' + (home ? 'vs' : 'at') + '</span> ' + ghEsc(opp.short || opp.name) + '</div>'
      + '<div class="gh-next-when">' + ghEsc(ghWhen(g, now)) + (c ? ' <span class="gh-count">· <span>in</span> ' + ghEsc(c) + '</span>' : '') + '</div>'
      + ghFooter(g, w).replace('gh-foot', 'gh-foot sm') + '</div>' + ghLogo(opp, 'big') + '</div>';
  }).join('') + '</div>';
}
function ghViewSchedule(hub, w, now) {
  const teams = ghTeamsFor(hub, w);
  const t = teams[0];
  if (!t) return '';
  const games = (t.upcoming || []).slice(0, Number(w.ghCount) || 6);
  if (!games.length) return '<div class="no-data gh-none"><span>' + (t.bye ? 'Bye week' : 'No games scheduled') + '</span></div>';
  return '<div class="gh-title">' + ghEsc(t.name) + '</div><div class="gh-list">' + games.map((g) => {
    const home = g.home.id === t.id, opp = home ? g.away : g.home;
    return '<div class="gh-row sched"><span class="gh-rwhen l">' + ghEsc(ghWhen(g, now)) + '</span><span class="gh-rt">' + ghLogo(opp, 'sm') + '<span class="gh-ra"><span>' + (home ? 'vs' : 'at') + '</span> ' + ghEsc(opp.short || opp.name) + '</span></span><span class="gh-rwhen">' + ghEsc(g.tv || '') + '</span></div>';
  }).join('') + '</div>';
}
function ghViewResults(hub, w, now) {
  const teams = ghTeamsFor(hub, w);
  const t = teams[0];
  if (!t) return '';
  const games = (t.recent || []).slice(0, Number(w.ghCount) || 6);
  if (!games.length) return '<div class="no-data gh-none"><span>No finished games yet</span></div>';
  return '<div class="gh-title">' + ghEsc(t.name) + (t.record ? ' <small>' + ghEsc(t.record) + '</small>' : '') + '</div><div class="gh-list">' + games.map((g) => {
    const home = g.home.id === t.id, me = home ? g.home : g.away, opp = home ? g.away : g.home;
    const res = me.winner ? 'W' : opp.winner ? 'L' : g.homeFirst ? 'D' : 'T';
    return '<div class="gh-row res"><span class="gh-wl ' + res + '">' + res + '</span><span class="gh-rt">' + ghLogo(opp, 'sm') + '<span class="gh-ra"><span>' + (home ? 'vs' : 'at') + '</span> ' + ghEsc(opp.short || opp.name) + '</span></span>'
      + '<b class="gh-rs">' + ghEsc(me.score) + '–' + ghEsc(opp.score) + '</b><span class="gh-rwhen">' + ghEsc(ghDayLabel(Date.parse(g.start), now)) + '</span></div>';
  }).join('') + '</div>';
}
function ghViewPickem(w, now, p, failed) {
  if (!p || p.ok === false) return '<div class="no-data gh-none"><span>' + (failed ? 'Could not load picks' : 'Loading picks…') + '</span></div>';
  const board = (w.ghPickBoard === 'season' ? p.season : p.week) || [];
  const profiles = new Map((p.profiles || []).map((x) => [x.id, x]));
  const games = (p.games || []).filter((g) => g.state !== 'post' || now - ghFinishedAt(g) < 36 * 3600000).slice(0, Number(w.ghCount) || 6);
  const dot = (pid) => { const pr = profiles.get(Number(pid)) || {}; return '<span class="gh-pdot" style="background:' + ghEsc(pr.color || '#7a8699') + '" data-name="' + ghEsc(pr.name || '') + '">' + ghEsc((pr.name || '?').slice(0, 1).toUpperCase()) + '</span>'; };
  const rows = games.map((g) => {
    const by = (tid) => Object.keys(g.picks || {}).filter((pid) => g.picks[pid] === tid).map(dot).join('');
    const [L, R] = ghLR(g);
    return '<div class="gh-row pk">' + ghRowTeam(L, g) + '<span class="gh-pks">' + by(L.id) + '</span><span class="gh-rsep">' + (g.state === 'pre' ? (g.homeFirst ? 'v' : '@') : '–') + (g.locked ? '' : (g.picked || []).map(dot).join('')) + '</span><span class="gh-pks">' + by(R.id) + '</span>' + ghRowTeam(R, g) + '</div>';
  }).join('');
  const lb = board.length ? '<div class="gh-board">' + board.slice(0, 8).map((b, i) => '<div class="gh-brow"><span class="gh-bpos">' + (i + 1) + '</span>' + dot(b.profile_id) + '<span class="gh-bname">' + ghEsc(b.name) + '</span><b>' + b.correct + '</b><small>–' + b.wrong + '</small>' + (w.ghPickBoard === 'season' && b.weeksWon ? '<small> ' + phqIco('trophy') + '' + b.weeksWon + '</small>' : '') + '</div>').join('') + '</div>' : '';
  return '<div class="gh-title"><span>' + (w.ghPickBoard === 'season' ? 'Pick’em · season' : 'Pick’em · this week') + '</span></div>' + lb + (rows ? '<div class="gh-list">' + rows + '</div>' : '<div class="no-data gh-none"><span>No games to pick</span></div>');
}

// The body of the widget or tile for one view: pick is the answer of /api/scores/pickem (only the pick'em view uses it), failed says the last fetch did not work. 'mine' is ghFollowedGames(hub, ghTeam).
function ghBody(hub, w, now, pick, failed, mine) {
  return ghBannerHtml(w) + ghBodyOnly(hub, w, now, pick, failed, mine);
}
function ghBodyOnly(hub, w, now, pick, failed, mine) {
  const view = w.ghView || 'live';
  if (view === 'pickem') return ghViewPickem(w, now, pick, failed);
  if (!(hub.followed || []).length && view !== 'scoreboard') return '<div class="no-data gh-none"><span>Follow teams in Settings › Game Hub</span></div>';
  if (view === 'scoreboard') return ghViewScoreboard(hub, w, now);
  if (view === 'next') return ghViewNext(hub, w, now);
  if (view === 'schedule') return ghViewSchedule(hub, w, now);
  if (view === 'results') return ghViewResults(hub, w, now);
  const g = ghPickGame(mine || ghFollowedGames(hub, ghTeamList(w)), w, now) || (((hub.teams || [])[0] || {}).next) || null;
  return g ? ghCard(g, w, now) : '<div class="no-data gh-none"><span>No game found</span></div>';
}
// Is what is on the wall old enough that a person should be told: the score service says it cannot reach ESPN, this screen could not reach the server for a while, or the newest answer is
// older than it should ever be (the server asks ESPN every 20 seconds to a minute around a followed game, every 10 minutes when nothing is on). Returns minutes old, or 0 when it is fine.
const GH_OLD_LIVE_MIN = 4, GH_OLD_IDLE_MIN = 25, GH_OLD_FETCH_MIN = 5;
function ghOldMinutes(hub, now, ctx) {
  if (!hub || hub.sample) return 0;
  const at = hub.updatedAt || 0;
  const live = Object.keys(hub.leagues || {}).some((k) => (hub.leagues[k] || []).some((g) => g.state === 'in' && g.followed));
  const age = at ? Math.max(0, Math.round((now - at) / 60000)) : 0;
  const fetchAge = ctx && ctx.failed && ctx.fetchedAt ? Math.round((now - ctx.fetchedAt) / 60000) : 0;
  if (fetchAge >= GH_OLD_FETCH_MIN) return Math.max(age, fetchAge);
  if (hub.stale && !at) return 1;                       // ESPN has not answered at all since the server started: nothing to date it by, but still say so
  if (hub.stale && age >= 2) return age;
  if (at && age >= (live ? GH_OLD_LIVE_MIN : GH_OLD_IDLE_MIN)) return age;
  return 0;
}
// The little line under the widget. The time it was last updated is shown when the widget asks for it; when the scores are OLD the line always shows, in a warning style, even with that switched off.
function ghStamp(hub, w, now, ctx) {
  const upd = hub.updatedAt ? ghHm(new Date(hub.updatedAt)) : '';
  const old = ghOldMinutes(hub, now || Date.now(), ctx);
  if (old) return '<div class="gh-upd gh-old"><span>Scores may be out of date</span>' + (upd ? ' · <span>Last update</span> ' + ghEsc(upd) + ' (' + old + ' <span>min ago</span>)' : '') + '</div>';
  return ghOn(w.ghUpdated, true) && upd ? '<div class="gh-upd"><span>Updated</span> ' + ghEsc(upd) + '</div>' : '';
}

// ---- score alerts --------------------------------------------------------------------------------------------------------------------------------------------------------
// A screen keeps the hubs it fetched (ghFeed). What it SHOWS is the newest one that is at least the TV wait old (ghAlertDelay), so a play is never on the wall before it is on the TV;
// each time the shown hub changes ghDetect compares it with the last shown one and reports what changed: a followed team scored, or its game ended. The page adds those to GH_ALERTS;
// the drawing above (ghBody, ghCard, ghSide) then shows them in the style each widget chose (ghAlert: off | flash | banner | full) for ghAlertSec seconds. Basketball is left out because it
// scores every half minute. Covered by test/unit/gamehub-alerts.test.js.
const GH_ALERT_KINDS = ['football', 'hockey', 'soccer', 'baseball', 'rugby', 'afl'];
let GH_ALERTS = [];
function ghInk(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#fff';
  const n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#14171f' : '#fff';
}
// What to call a score of this size in this sport; '' when it is not worth an announcement (a football extra point).
function ghWordFor(kind, pts) {
  if (kind === 'football') return pts >= 6 ? 'Touchdown' : pts === 3 ? 'Field goal' : pts === 2 ? 'Two points' : '';
  if (kind === 'baseball') return pts === 1 ? 'Run scores' : pts + ' runs score';
  if (kind === 'rugby') return pts >= 5 ? 'Try' : pts === 3 ? 'Penalty kick' : pts === 2 ? 'Conversion' : '';
  if (kind === 'afl') return pts >= 6 ? 'Goal' : '';
  return 'Goal';
}
function ghDetect(prev, hub) {
  const out = [];
  for (const k of Object.keys((hub && hub.leagues) || {})) for (const g of hub.leagues[k] || []) {
    if (!g.followed) continue;
    const cur = { h: Number(g.home.score) || 0, a: Number(g.away.score) || 0, state: g.state }, p = prev.get(g.id);
    prev.set(g.id, cur);
    if (!p) continue;
    const scoreLine = () => { const [L, R] = ghLR(g); return (L.abbr || L.short) + ' ' + (Number(L.score) || 0) + '–' + (Number(R.score) || 0) + ' ' + (R.abbr || R.short); };
    if (g.state !== 'pre' && GH_ALERT_KINDS.includes(g.kind)) {
      for (const [side, d] of [['home', cur.h - p.h], ['away', cur.a - p.a]]) {
        if (d <= 0) continue;
        const word = ghWordFor(g.kind, d), t = g[side];
        if (!word) continue;
        out.push({ id: g.id + ':' + side + ':' + cur.h + '-' + cur.a, kind: 'score', gameId: g.id, league: g.league, teams: [g.home.id, g.away.id], teamId: t.id, name: t.short || t.name, abbr: t.abbr || t.short, color: t.color || t.alt || '#5aa2f0', ink: ghInk(t.color || t.alt || '#5aa2f0'), word, plus: '+' + d, line: scoreLine() });
      }
    }
    if (p.state === 'in' && g.state === 'post') {
      const w = g.home.winner ? g.home : g.away.winner ? g.away : null;
      out.push({ id: g.id + ':final', kind: 'final', gameId: g.id, league: g.league, teams: [g.home.id, g.away.id], teamId: w ? w.id : '', name: w ? (w.short || w.name) + ' win' : 'Draw', abbr: w ? (w.abbr || w.short) : '', color: (w && (w.color || w.alt)) || '#5aa2f0', ink: ghInk((w && (w.color || w.alt)) || '#5aa2f0'), word: 'Final', plus: '', line: scoreLine() });
    }
  }
  return out;
}
// The hubs a screen has fetched, and which one it shows. push() each answer; advance(delaySec) says which to draw now and what changed since the last one drawn.
function ghFeed() {
  const f = { snaps: [], shown: null, prev: new Map() };
  f.push = (hub, now) => { if (hub && hub.leagues) f.snaps.push({ at: now, hub }); };
  f.advance = (delaySec, now) => {
    if (!f.snaps.length) return { hub: f.shown, events: [], changed: false };
    const cut = now - (Number(delaySec) || 0) * 1000;
    let pick = null;
    for (const s of f.snaps) if (s.at <= cut) pick = s;
    if (!pick) pick = f.snaps[0];                                    // just opened: show what there is, nothing is announced for it
    f.snaps = f.snaps.filter((s) => s.at >= pick.at);
    if (pick.hub === f.shown) return { hub: f.shown, events: [], changed: false };
    const events = ghDetect(f.prev, pick.hub);
    f.shown = pick.hub;
    return { hub: pick.hub, events, changed: true };
  };
  return f;
}
const ghAlertMs = (w) => (Number(w.ghAlertSec) || 8) * 1000;
function ghAlertAdd(events, now) {
  GH_ALERTS = GH_ALERTS.filter((e) => now - e.at < 60000).concat(events.map((e) => ({ ...e, at: now })));
}
// The announcement a widget is showing right now, or null: the newest one that is still in its time and is about a game the widget covers.
function ghAlertNow(w, now) {
  const style = w.ghAlert;
  if (!style || style === 'off') return null;
  const t = now === undefined ? Date.now() : now, ms = ghAlertMs(w) + 600;
  const teamIds = ghTeamList(w).map((k) => k.split(':')[1]);
  for (let i = GH_ALERTS.length - 1; i >= 0; i--) {
    const e = GH_ALERTS[i];
    if (t - e.at >= ms) continue;
    if (teamIds.length && !teamIds.some((id) => e.teams.includes(id))) continue;
    return { ...e, ago: t - e.at };
  }
  return null;
}
const ghDelay = (ms) => 'animation-delay:' + (-(ms / 1000)).toFixed(2) + 's;';
// the banner drawn inside the widget (slides in, holds, slides out; animation delays are negative so a redraw mid-way carries on from where it was)
function ghBannerHtml(w) {
  if (w.ghAlert !== 'banner') return '';
  const e = ghAlertNow(w);
  if (!e) return '';
  const total = ghAlertMs(w) / 1000, out = Math.max(0.5, total - 0.5), ago = e.ago / 1000;
  return '<div class="gh-banner" style="--c:' + ghEsc(e.color) + ';--ink:' + ghEsc(e.ink) + ';animation:ghbin .45s ease-out backwards,ghbout .45s ease-in forwards;animation-delay:' + (-ago).toFixed(2) + 's,' + (out - ago).toFixed(2) + 's">'
    + '<span class="gh-banner-badge">' + ghEsc(e.abbr) + '</span><span class="gh-banner-text"><b>' + ghEsc(e.word) + '</b><span>' + ghEsc(e.name) + ' · ' + ghEsc(e.line) + '</span></span>'
    + (e.plus ? '<span class="gh-banner-plus">' + ghEsc(e.plus) + '</span>' : '') + '</div>';
}
// is this team of this game the one an announcement is about, and for how long has it been up (ms), else -1
function ghPopAge(g, t, w) {
  const e = ghAlertNow(w);
  if (!e || e.gameId !== g.id || e.ago > 1700) return -1;
  return (e.kind === 'score' && e.teamId === t.id) || e.kind === 'final' ? e.ago : -1;
}
// the card glows in the scoring team's color for a moment: [class, style]
function ghCardFlash(g, w) {
  const e = ghAlertNow(w);
  return e && e.gameId === g.id && e.ago < 1700 ? [' flash', '--fc:' + ghEsc(e.color) + ';' + ghDelay(e.ago)] : ['', ''];
}
// a full-screen announcement: one layer on top of the whole page, gone by itself
function ghOverlay(e, sec) {
  if (typeof document === 'undefined' || !e) return;
  const old = document.getElementById('gh-over'); if (old) old.remove();
  const d = document.createElement('div');
  d.id = 'gh-over'; d.className = 'gh-over'; d.style.setProperty('--c', e.color); d.style.setProperty('--ink', e.ink);
  d.innerHTML = '<div><div class="gh-over-big">' + ghEsc(e.word) + '</div><div class="gh-over-line">' + ghEsc(e.name) + (e.plus ? ' ' + ghEsc(e.plus) : '') + ' · ' + ghEsc(e.line) + '</div></div>';
  document.body.appendChild(d);
  requestAnimationFrame(() => d.classList.add('on'));
  setTimeout(() => { d.classList.remove('on'); setTimeout(() => d.remove(), 500); }, Math.max(2, Math.min(sec || 6, 8)) * 1000);
}
function ghChime() {
  try {
    const A = window.AudioContext || window.webkitAudioContext, ctx = new A(), t0 = ctx.currentTime;
    [[659.25, 0], [880, 0.14], [1318.5, 0.28]].forEach(([f, d]) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.5); o.start(t0 + d); o.stop(t0 + d + 0.55); });
    setTimeout(() => { try { ctx.close(); } catch (e) { /* closed */ } }, 1500);
  } catch (e) { /* this screen does not allow sound */ }
}
// What a page does with the events a feed reports: remember them, and start the one-off parts (the full-screen layer, the chime) for the widgets that asked.
function ghAlertFire(events, widgets, now) {
  if (!events.length) return;
  ghAlertAdd(events, now);
  const on = widgets.filter((w) => w.ghAlert && w.ghAlert !== 'off');
  const e = events[events.length - 1];
  const full = on.find((w) => w.ghAlert === 'full' && ghAlertNow(w, now));
  if (full) ghOverlay(e, ghAlertMs(full) / 1000);
  if (on.some((w) => w.ghAlertSound && ghAlertNow(w, now))) ghChime();
}
