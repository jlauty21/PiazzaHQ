'use strict';
// Game Hub (live sports scores). One household-wide list of followed teams, games from ESPN's public scoreboard (no key), an optional family pick'em,
// a calendar feed of the followed teams' games, and an optional per-device download of team logos.
// What it does and why: GAME-HUB-PLAN.md. Covered by test/unit/scores.test.js (real ESPN responses saved under test/fixtures/espn) and test/api/scores.test.js.
//
// ESPN's scoreboard is an unofficial, undocumented API. So: nothing here throws at the screen (the last good data is kept and marked stale), polling is gentle and
// adaptive (20 s while a followed game is live, 60 s close to kickoff, 10 minutes otherwise, one request per league however many screens ask), and a switch in
// Settings (gh_enabled = 0) stops every request. Team logos are the teams' and leagues' trademarks: none are shipped or hosted; each device fetches the ones it needs from
// ESPN's own address into its own data folder. Following a team means agreeing to that (the app says so where teams are added); "Remove them" in Settings turns it off.
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const LOGO_HOST = 'a.espncdn.com';

// the leagues a household can follow. `kind` picks which extra details a game card can show.
const LEAGUES = {
  nfl:   { sport: 'football',   league: 'nfl',                       name: 'NFL',            kind: 'football' },
  ncaaf: { sport: 'football',   league: 'college-football',          name: 'College Football', kind: 'football' },
  nba:   { sport: 'basketball', league: 'nba',                       name: 'NBA',            kind: 'basketball' },
  wnba:  { sport: 'basketball', league: 'wnba',                      name: 'WNBA',           kind: 'basketball' },
  ncaam: { sport: 'basketball', league: 'mens-college-basketball',   name: "Men's College Basketball",   kind: 'basketball' },
  ncaaw: { sport: 'basketball', league: 'womens-college-basketball', name: "Women's College Basketball", kind: 'basketball' },
  mlb:   { sport: 'baseball',   league: 'mlb',                       name: 'MLB',            kind: 'baseball' },
  nhl:   { sport: 'hockey',     league: 'nhl',                       name: 'NHL',            kind: 'hockey' },
  mls:   { sport: 'soccer',     league: 'usa.1',                     name: 'MLS',            kind: 'soccer' },
};
// Leagues outside the U.S. (ESPN covers them with the same scoreboard shape). Football (soccer), rugby and Australian rules list the HOME side first ("Arsenal v Chelsea"),
// the American sports list the away side first ("Chelsea at Arsenal"); see HOME_FIRST below.
const intl = (kind, sport, defs) => { for (const [key, league, name] of defs) LEAGUES[key] = { sport, league, name, kind }; };
intl('soccer', 'soccer', [
  ['nwsl', 'usa.nwsl', 'NWSL'],
  ['epl', 'eng.1', 'Premier League'], ['championship', 'eng.2', 'EFL Championship'], ['facup', 'eng.fa', 'FA Cup'], ['carabao', 'eng.league_cup', 'Carabao Cup'],
  ['wsl', 'eng.w.1', "Women's Super League"], ['scotprem', 'sco.1', 'Scottish Premiership'],
  ['laliga', 'esp.1', 'La Liga'], ['laliga2', 'esp.2', 'La Liga 2'], ['copadelrey', 'esp.copa_del_rey', 'Copa del Rey'],
  ['bundesliga', 'ger.1', 'Bundesliga'], ['bundesliga2', 'ger.2', '2. Bundesliga'],
  ['seriea', 'ita.1', 'Serie A'], ['serieb', 'ita.2', 'Serie B'], ['ligue1', 'fra.1', 'Ligue 1'], ['ligue2', 'fra.2', 'Ligue 2'],
  ['eredivisie', 'ned.1', 'Eredivisie'], ['primeira', 'por.1', 'Primeira Liga'], ['jupiler', 'bel.1', 'Belgian Pro League'], ['superlig', 'tur.1', 'Süper Lig'],
  ['greek', 'gre.1', 'Greek Super League'], ['austria', 'aut.1', 'Austrian Bundesliga'], ['swiss', 'sui.1', 'Swiss Super League'],
  ['denmark', 'den.1', 'Danish Superliga'], ['sweden', 'swe.1', 'Allsvenskan'], ['norway', 'nor.1', 'Eliteserien'],
  ['ucl', 'uefa.champions', 'Champions League'], ['uel', 'uefa.europa', 'Europa League'], ['uecl', 'uefa.europa.conf', 'Conference League'],
  ['nations', 'uefa.nations', 'UEFA Nations League'], ['euro', 'uefa.euro', 'European Championship'], ['weuro', 'uefa.weuro', "Women's European Championship"],
  ['ligamx', 'mex.1', 'Liga MX'], ['brasileirao', 'bra.1', 'Brasileirão'], ['argprimera', 'arg.1', 'Liga Profesional (Argentina)'], ['colombia', 'col.1', 'Primera A (Colombia)'], ['chile', 'chi.1', 'Primera División (Chile)'],
  ['libertadores', 'conmebol.libertadores', 'Copa Libertadores'], ['copaamerica', 'conmebol.america', 'Copa América'], ['concacafcl', 'concacaf.champions', 'Concacaf Champions Cup'], ['goldcup', 'concacaf.gold', 'Gold Cup'],
  ['aleague', 'aus.1', 'A-League'], ['jleague', 'jpn.1', 'J1 League'], ['csl', 'chn.1', 'Chinese Super League'], ['isl', 'ind.1', 'Indian Super League'], ['psl', 'rsa.1', 'South African Premiership'],
  ['asiancup', 'afc.asian.cup', 'AFC Asian Cup'], ['afcon', 'caf.nations', 'Africa Cup of Nations'],
  ['worldcup', 'fifa.world', 'World Cup'], ['wwc', 'fifa.wwc', "Women's World Cup"], ['cwc', 'fifa.cwc', 'Club World Cup'],
]);
intl('rugby', 'rugby', [
  ['sixnations', '180659', 'Six Nations'], ['rugbychamp', '244293', 'The Rugby Championship'], ['rugbytest', '289234', 'Rugby internationals'], ['rwc', '164205', 'Rugby World Cup'],
  ['premrugby', '267979', 'Premiership Rugby'], ['urc', '270557', 'United Rugby Championship'], ['top14', '270559', 'Top 14'], ['championscup', '271937', 'Champions Cup'],
  ['superrugby', '242041', 'Super Rugby Pacific'], ['mlr', '289262', 'Major League Rugby'],
]);
intl('rugby', 'rugby-league', [['nrl', '3', 'NRL']]);
intl('afl', 'australian-football', [['afl', 'afl', 'AFL']]);
const LEAGUE_KEYS = Object.keys(LEAGUES);
const HOME_FIRST = new Set(['soccer', 'rugby', 'afl']);
// the continental club competitions: a followed club also plays in these, and ESPN lists a club's games per competition, so they are looked at for every followed club in them
const SOCCER_CUPS = ['ucl', 'uel', 'uecl'];
// rough length of a game, used for the calendar entries and as a fallback for how long a finished game lingers
const DURATION_MIN = { football: 195, basketball: 150, baseball: 180, hockey: 155, soccer: 120, rugby: 105, afl: 150 };

const MIN = 60 * 1000;
const TTL_LIVE = 20 * 1000, TTL_SOON = 60 * 1000, TTL_IDLE = 10 * MIN;
const SCHEDULE_TTL = 30 * MIN, TEAMS_TTL = 24 * 60 * MIN;

function num(v) {
  if (v && typeof v === 'object') v = v.value !== undefined ? v.value : v.displayValue;
  if (v === undefined || v === null || v === '') return null;
  const val = Number(v);
  return Number.isFinite(val) ? val : null;
}
const hex = (c) => (typeof c === 'string' && /^[0-9a-f]{6}$/i.test(c) ? '#' + c.toLowerCase() : '');

// ---- turning ESPN's shapes into one plain game shape (the schedule endpoint and the scoreboard differ in small ways) ----
function normTeam(c) {
  const tm = (c && c.team) || {};
  const recs = Array.isArray(c && c.records) ? c.records : [];
  const rec = recs.find((r) => r && (r.type === 'total' || r.name === 'overall')) || recs[0] || null;
  const rank = c && c.curatedRank && Number(c.curatedRank.current);
  const logo = tm.logo || (Array.isArray(tm.logos) && tm.logos[0] && tm.logos[0].href) || '';
  return {
    id: String(tm.id !== undefined ? tm.id : (c && c.id) || ''),
    name: tm.displayName || tm.name || tm.location || '',
    short: tm.shortDisplayName || tm.name || '',
    abbr: tm.abbreviation || '',
    color: hex(tm.color), alt: hex(tm.alternateColor),
    logo: typeof logo === 'string' ? logo : '',
    score: num(c && c.score),
    record: (rec && rec.summary) || '',
    rank: rank && rank > 0 && rank < 99 ? rank : null,
    winner: !!(c && c.winner === true),
    homeAway: (c && c.homeAway) || '',
    lines: Array.isArray(c && c.linescores) ? c.linescores.map((l) => num(l)) : [],
  };
}

function broadcastNames(comp) {
  const out = [];
  for (const b of (comp.broadcasts || [])) for (const nm of (b.names || [])) if (nm && !out.includes(nm)) out.push(nm);
  if (!out.length) for (const g of (comp.geoBroadcasts || [])) { const nm = g && g.media && g.media.shortName; if (nm && !out.includes(nm)) out.push(nm); }
  return out.join(', ');
}

function normSituation(comp, kind) {
  const s = comp.situation;
  if (!s || typeof s !== 'object') return null;
  const out = {};
  const lp = s.lastPlay;
  if (lp && lp.text) out.lastPlay = String(lp.text);
  const pr = lp && lp.probability;
  if (pr && (pr.homeWinPercentage !== undefined || pr.awayWinPercentage !== undefined)) {
    out.homeWin = num(pr.homeWinPercentage); out.awayWin = num(pr.awayWinPercentage);
  }
  if (kind === 'football') {
    if (s.downDistanceText || s.shortDownDistanceText) out.downDistance = s.downDistanceText || s.shortDownDistanceText;
    if (s.possessionText) out.possessionText = s.possessionText;
    if (s.possession !== undefined && s.possession !== null) out.possession = String(s.possession);
    if (s.isRedZone) out.redZone = true;
  } else if (kind === 'baseball') {
    out.balls = num(s.balls); out.strikes = num(s.strikes); out.outs = num(s.outs);
    out.onFirst = !!s.onFirst; out.onSecond = !!s.onSecond; out.onThird = !!s.onThird;
  }
  return Object.keys(out).length ? out : null;
}

function normEvent(ev, leagueKey) {
  const L = LEAGUES[leagueKey];
  if (!ev || !L) return null;
  const comp = (Array.isArray(ev.competitions) && ev.competitions[0]) || null;
  if (!comp) return null;
  const st = comp.status || ev.status || {};
  const type = st.type || {};
  const teams = (comp.competitors || []).map(normTeam);
  const home = teams.find((t) => t.homeAway === 'home') || teams[0];
  const away = teams.find((t) => t.homeAway === 'away') || teams[1];
  if (!home || !away) return null;
  const venue = comp.venue || {};
  const addr = venue.address || {};
  const odds = Array.isArray(comp.odds) && comp.odds[0] ? comp.odds[0] : null;
  const note = Array.isArray(comp.notes) && comp.notes[0] && comp.notes[0].headline;
  const state = type.state === 'in' || type.state === 'post' ? type.state : 'pre';
  return {
    id: `${leagueKey}:${ev.id}`,
    eventId: String(ev.id),
    league: leagueKey, leagueName: L.name, kind: L.kind, homeFirst: HOME_FIRST.has(L.kind),
    state,
    completed: !!type.completed,
    postponed: /postpone|cancel|suspend|delay/i.test(String(type.name || '') + ' ' + String(type.description || '')) && state !== 'post',
    detail: type.shortDetail || type.detail || '',
    period: num(st.period), clock: st.displayClock || '',
    start: ev.date || comp.date || '',
    venue: venue.fullName || '', city: [addr.city, addr.state].filter(Boolean).join(', '), indoor: venue.indoor === true,
    tv: broadcastNames(comp),
    odds: odds && (odds.details || odds.overUnder) ? { line: odds.details || '', overUnder: num(odds.overUnder) } : null,
    note: note || '', series: (comp.series && comp.series.summary) || '',
    seasonType: ev.season && ev.season.type ? Number(ev.season.type) : null,
    home, away,
    situation: normSituation(comp, L.kind),
  };
}

// A made-up hub for the layout editor's "Preview with a sample game": two invented teams, one game on right now, a game tomorrow and two results. Nothing about it is real, and it is
// never stored; the editor's preview asks for it instead of the real /api/scores/hub, so a widget can be designed in the off-season.
function sampleHub(nowMs) {
  const t0 = Number.isFinite(nowMs) ? nowMs : Date.now();
  const side = (id, name, short, abbr, color, alt, score, rec, away) => ({ homeAway: away ? 'away' : 'home', team: { id, displayName: name, shortDisplayName: short, abbreviation: abbr, color, alternateColor: alt }, score: String(score), records: [{ type: 'total', summary: rec }] });
  const ev = (id, startMs, state, home, away) => normEvent({
    id, date: new Date(startMs).toISOString(), season: { type: 2 },
    competitions: [{ venue: { fullName: 'Hawks Field', address: { city: 'Springfield', state: 'CO' }, indoor: false },
      status: { displayClock: state === 'in' ? '4:12' : '0:00', period: state === 'pre' ? 0 : 3, type: { state, completed: state === 'post', shortDetail: state === 'in' ? '4:12 - 3rd' : state === 'post' ? 'Final' : 'Sun 1:00 PM', name: state === 'in' ? 'STATUS_IN_PROGRESS' : state === 'post' ? 'STATUS_FINAL' : 'STATUS_SCHEDULED' } },
      competitors: [home, away], broadcasts: [{ names: ['FOX'] }],
      ...(state === 'in' ? { situation: { downDistanceText: '2nd & 6 at TIG 34', possessionText: 'HWK ball', possession: 'sample-1', lastPlay: { text: 'Pass complete to the right for 9 yards.', probability: { homeWinPercentage: 0.64, awayWinPercentage: 0.36 } } } } : {}) }],
  }, 'nfl');
  const HAWKS = { league: 'nfl', id: 'sample-1', name: 'Springfield Hawks', short: 'Hawks', abbr: 'HWK', color: '#1b5e9b', alt: '#f2b134' };
  const hawks = (score, away) => side('sample-1', HAWKS.name, HAWKS.short, HAWKS.abbr, '1b5e9b', 'f2b134', score, '6-3', away);
  const tigers = (score, away) => side('sample-2', 'Riverton Tigers', 'Tigers', 'TIG', 'd9531e', '222222', score, '5-4', away);
  const wolves = (score, away) => side('sample-3', 'Lakeside Wolves', 'Wolves', 'WLV', '3c6e47', 'cfd8dc', score, '4-5', away);
  const live = ev('sample-live', t0 - 95 * MIN, 'in', hawks(21), tigers(17, true));
  const next = ev('sample-next', t0 + 26 * 60 * MIN, 'pre', wolves(0), hawks(0, true));
  const results = [ev('sample-d1', t0 - 7 * 24 * 60 * MIN, 'post', hawks(27), wolves(20, true)), ev('sample-d2', t0 - 14 * 24 * 60 * MIN, 'post', tigers(24), hawks(31, true))];
  results[0].home.winner = true; results[1].away.winner = true;
  const mark = (g, extra = {}) => ({ ...g, followed: true, finalSeenAt: null, ...extra });
  return {
    ok: true, enabled: true, sample: true, now: t0, liveSec: 20, followed: [HAWKS], stale: false, updatedAt: t0,
    leagues: { nfl: [mark(live), mark(next)] },
    teams: [{ ...HAWKS, record: '6-3', standing: '1st in the West', bye: false, next: mark(next), upcoming: [mark(live), mark(next)], recent: results.map((g) => mark(g, { finalSeenAt: t0 - 3600000 })), scheduleFailed: false }],
  };
}

function normScoreboard(raw, leagueKey) {
  const games = [];
  for (const ev of (raw && raw.events) || []) { const g = normEvent(ev, leagueKey); if (g) games.push(g); }
  const bye = new Set(((raw && raw.week && raw.week.teamsOnBye) || []).map((t) => String(t.id)));
  return { games, bye };
}

function normTeams(raw) {
  const list = (((raw || {}).sports || [])[0] || {}).leagues;
  const teams = (((list || [])[0]) || {}).teams || [];
  return teams.map((x) => x.team || x).filter(Boolean).map((t) => ({
    id: String(t.id), name: t.displayName || t.name || '', short: t.shortDisplayName || t.name || '', abbr: t.abbreviation || '',
    color: hex(t.color), alt: hex(t.alternateColor),
    logo: (Array.isArray(t.logos) && t.logos[0] && t.logos[0].href) || '',
  })).filter((t) => t.id && t.name);
}

// the calendar entry for one game (RFC 5545 text rules: escape , ; \ and newlines, fold at 75 octets)
function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function icsFold(line) {
  const out = []; let cur = '';
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch; }
  out.push(cur);
  return out.join('\r\n');
}
const icsStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function buildCalendar(games, calName) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Piazza HQ//Game Hub//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', icsFold('X-WR-CALNAME:' + icsEscape(calName || 'Game Hub'))];
  for (const g of games) {
    const s = new Date(g.start);
    if (Number.isNaN(s.getTime())) continue;
    const e = new Date(s.getTime() + (DURATION_MIN[g.kind] || 180) * MIN);
    const first = g.homeFirst ? g.home : g.away, second = g.homeFirst ? g.away : g.home;     // soccer, rugby: "Home v Away"; American sports: "Away at Home"
    let title = `${first.short || first.name} ${g.homeFirst ? 'v' : 'at'} ${second.short || second.name}`;
    if (g.state === 'post') title = `${first.short || first.name} ${first.score ?? ''} - ${second.short || second.name} ${second.score ?? ''} (Final)`;
    const desc = [g.leagueName, g.tv ? 'TV: ' + g.tv : '', g.odds && g.odds.line ? 'Line: ' + g.odds.line : ''].filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT', `UID:gamehub-${g.id.replace(/[^a-z0-9:-]/gi, '')}@piazzahq`, `DTSTAMP:${icsStamp(new Date())}`, `DTSTART:${icsStamp(s)}`, `DTEND:${icsStamp(e)}`,
      icsFold('SUMMARY:' + icsEscape(title)));
    if (g.venue || g.city) L.push(icsFold('LOCATION:' + icsEscape([g.venue, g.city].filter(Boolean).join(', '))));
    if (desc) L.push(icsFold('DESCRIPTION:' + icsEscape(desc)));
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}

module.exports = function registerScores({ app, db, getSetting, setSetting, broadcastUpdate, fetchWithTimeout, isSlave, hostBaseURL, dataPath, fs, path, now }) {
  const clock = now || (() => Date.now());
  const say = (m) => { try { console.warn('[scores] ' + m); } catch {} };

  db.exec(`
    CREATE TABLE IF NOT EXISTS gh_games (
      game_id TEXT PRIMARY KEY, league TEXT, start_time TEXT, state TEXT,
      home_id TEXT, home_name TEXT, home_abbr TEXT, away_id TEXT, away_name TEXT, away_abbr TEXT,
      home_score INTEGER, away_score INTEGER, winner_id TEXT, final_seen_at INTEGER, updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS gh_picks (
      profile_id INTEGER NOT NULL, game_id TEXT NOT NULL, pick_team_id TEXT NOT NULL, made_at INTEGER,
      PRIMARY KEY (profile_id, game_id)
    );
    CREATE TABLE IF NOT EXISTS gh_tiebreaks (
      profile_id INTEGER NOT NULL, week_start INTEGER NOT NULL, game_id TEXT NOT NULL, guess INTEGER NOT NULL, made_at INTEGER,
      PRIMARY KEY (profile_id, week_start)
    );
  `);

  // ---- settings: one household-wide list of followed teams ----
  const enabled = () => getSetting('gh_enabled') !== '0';
  function getFollowed() {
    try {
      const v = JSON.parse(getSetting('gh_followed') || '[]');
      return Array.isArray(v) ? v.filter((t) => t && LEAGUES[t.league] && t.id) : [];
    } catch { return []; }
  }
  function cleanFollowed(list) {
    if (!Array.isArray(list)) return null;
    const seen = new Set(); const out = [];
    for (const item of list) {
      if (!item || !LEAGUES[item.league] || !item.id) continue;
      const key = item.league + ':' + String(item.id);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        league: item.league, id: String(item.id).slice(0, 20), name: String(item.name || '').slice(0, 80), short: String(item.short || '').slice(0, 40), abbr: String(item.abbr || '').slice(0, 10),
        color: hex(String(item.color || '').replace('#', '')), alt: hex(String(item.alt || '').replace('#', '')),
      });
      if (out.length >= 40) break;
    }
    return out;
  }

  // ---- ESPN access with a shared cache ----
  async function espn(url) {
    const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'PiazzaHQ/1.0 (family wall display)', 'Accept': 'application/json' }, timeoutMs: 8000, timeoutMessage: 'Timed out asking ESPN' });
    if (res.status !== 200) throw new Error('ESPN answered HTTP ' + res.status);
    try { return await res.json(); } catch { throw new Error('ESPN sent something unreadable'); }
  }
  const sbCache = new Map();        // league -> { at, ttl, games, bye, failedAt }
  const sbInflight = new Map();
  const schedCache = new Map();     // "league:team" -> { at, games, bye }
  const schedInflight = new Map();
  const teamsCache = new Map();     // league -> { at, teams }

  // a club has the same id in every soccer competition, so a followed club counts as "mine" in all of them (its league, its cup, the Champions League)
  const isSoccer = (leagueKey) => !!LEAGUES[leagueKey] && LEAGUES[leagueKey].kind === 'soccer';
  function mineIds(leagueKey) {
    const soccer = isSoccer(leagueKey);
    return new Set(getFollowed().filter((t) => t.league === leagueKey || (soccer && isSoccer(t.league))).map((t) => t.id));
  }
  // How often a game in progress is asked of ESPN again, in seconds (Settings > Game Hub > Refresh while a game is on). ESPN itself only changes every 10 to 30 seconds, so 10 is the floor.
  const LIVE_SECS = [10, 15, 20, 30, 60];
  function liveSec() { const n = Number(getSetting('gh_live_sec')); return LIVE_SECS.includes(n) ? n : TTL_LIVE / 1000; }
  const liveMs = () => liveSec() * 1000;
  function ttlFor(leagueKey, games) {
    const ids = mineIds(leagueKey);
    const nowMs = clock();
    let ttl = TTL_IDLE;
    for (const g of games || []) {
      const mine = ids.has(g.home.id) || ids.has(g.away.id);
      const startMs = Date.parse(g.start);
      if (g.state === 'in') ttl = Math.min(ttl, mine ? liveMs() : TTL_SOON);
      else if (g.state === 'pre' && Number.isFinite(startMs) && startMs - nowMs < 3 * 60 * MIN && mine) ttl = Math.min(ttl, TTL_SOON);
    }
    return ttl;
  }
  async function scoreboard(leagueKey) {
    const L = LEAGUES[leagueKey];
    const c = sbCache.get(leagueKey);
    if (c && clock() - c.at < c.ttl) return { ...c, stale: false };
    if (c && c.failedAt && clock() - c.failedAt < 30 * 1000) return { ...c, stale: true };      // do not hammer ESPN while it is down
    if (!sbInflight.has(leagueKey)) {
      sbInflight.set(leagueKey, (async () => {
        try {
          const raw = await espn(`${ESPN}/${L.sport}/${L.league}/scoreboard${L.league === 'college-football' || L.league.includes('college-basketball') ? '?limit=300' : ''}`);
          const nb = normScoreboard(raw, leagueKey);
          const entry = { at: clock(), ttl: ttlFor(leagueKey, nb.games), games: nb.games, bye: nb.bye };
          sbCache.set(leagueKey, entry);
          noteGames(nb.games);
          return { ...entry, stale: false };
        } catch (e) {
          say(`${leagueKey} scoreboard: ${e && e.message}`);
          const old = sbCache.get(leagueKey);
          if (old) { old.failedAt = clock(); return { ...old, stale: true }; }
          return { at: 0, ttl: 0, games: [], bye: new Set(), stale: true, failed: true };
        } finally { sbInflight.delete(leagueKey); }
      })());
    }
    return sbInflight.get(leagueKey);
  }
  async function schedule(leagueKey, teamId) {
    const L = LEAGUES[leagueKey]; const key = leagueKey + ':' + teamId;
    const c = schedCache.get(key);
    if (c && clock() - c.at < SCHEDULE_TTL) return c;
    if (!schedInflight.has(key)) {
      schedInflight.set(key, (async () => {
        try {
          // ESPN has no team schedule for rugby (the league scoreboard stands in, see teamGames); for soccer a team's schedule lists only the games already played, and the fixtures
          // to come are a second request (?fixture=true)
          if (L.kind === 'rugby') { const entry = { at: clock(), games: [], record: '', standing: '', unsupported: true }; schedCache.set(key, entry); return entry; }
          const url = `${ESPN}/${L.sport}/${L.league}/teams/${encodeURIComponent(teamId)}/schedule`;
          const raws = L.kind === 'soccer' ? await Promise.all([espn(url), espn(url + '?fixture=true').catch(() => null)]) : [await espn(url)];
          const raw = raws[0];
          const seenIds = new Set(); const games = [];
          for (const r of raws) for (const ev of (r && r.events) || []) { const g = normEvent(ev, leagueKey); if (g && !seenIds.has(g.id)) { seenIds.add(g.id); games.push(g); } }
          games.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
          const entry = { at: clock(), games, record: (raw.team && raw.team.recordSummary) || '', standing: (raw.team && raw.team.standingSummary) || '' };
          schedCache.set(key, entry);
          noteGames(games);
          return entry;
        } catch (e) {
          say(`${key} schedule: ${e && e.message}`);
          return c || { at: 0, games: [], record: '', standing: '', failed: true };
        } finally { schedInflight.delete(key); }
      })());
    }
    return schedInflight.get(key);
  }
  async function teamList(leagueKey) {
    const L = LEAGUES[leagueKey];
    const c = teamsCache.get(leagueKey);
    if (c && clock() - c.at < TEAMS_TTL) return c.teams;
    try {
      const raw = await espn(`${ESPN}/${L.sport}/${L.league}/teams?limit=1000`);
      const teams = normTeams(raw).sort((a, b) => a.name.localeCompare(b.name));
      teamsCache.set(leagueKey, { at: clock(), teams });
      return teams;
    } catch (e) { say(`${leagueKey} teams: ${e && e.message}`); return c ? c.teams : []; }
  }

  // which clubs are in each continental competition (the team lists are cached for a day)
  const cupIdsInflight = new Map();
  function cupIds(cup) {
    if (!cupIdsInflight.has(cup)) cupIdsInflight.set(cup, teamList(cup).then((list) => new Set(list.map((x) => x.id))).finally(() => cupIdsInflight.delete(cup)));
    return cupIdsInflight.get(cup);
  }
  async function cupsFor(t) {
    if (!isSoccer(t.league)) return [];
    const out = [];
    for (const cup of SOCCER_CUPS) if (cup !== t.league && (await cupIds(cup)).has(t.id)) out.push(cup);
    return out;
  }
  // one followed team's games: its own league plus, for a club, the continental competitions it is in, in date order
  async function teamGames(t) {
    const cups = await cupsFor(t);
    const leagues = [t.league, ...cups];
    const parts = await Promise.all(leagues.map((k) => schedule(k, t.id)));
    // soccer, rugby and Australian rules: the day's scoreboard (already fetched, so no extra request) also counts, and its copy of a game is the live one, so it goes first
    const boards = HOME_FIRST.has(LEAGUES[t.league].kind) ? await Promise.all(leagues.map((k) => scoreboard(k))) : [];
    const seen = new Set(); const games = [];
    for (const list of [...boards.map((b) => (b.games || []).filter((g) => g.home.id === t.id || g.away.id === t.id)), ...parts.map((part) => part.games || [])]) {
      for (const g of list) if (!seen.has(g.id)) { seen.add(g.id); games.push(g); }
    }
    games.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    return { ...parts[0], games, failed: !!parts[0].failed };
  }

  // ---- remembering finished games (for pick'em scoring and for how long a final stays up) ----
  const upsertGame = db.prepare(`
    INSERT INTO gh_games (game_id, league, start_time, state, home_id, home_name, home_abbr, away_id, away_name, away_abbr, home_score, away_score, winner_id, final_seen_at, updated_at)
    VALUES (@id, @league, @start, @state, @hid, @hname, @habbr, @aid, @aname, @aabbr, @hs, @as, @win, @fin, @upd)
    ON CONFLICT(game_id) DO UPDATE SET start_time=excluded.start_time, state=excluded.state, home_score=excluded.home_score, away_score=excluded.away_score,
      winner_id=COALESCE(excluded.winner_id, gh_games.winner_id), final_seen_at=COALESCE(gh_games.final_seen_at, excluded.final_seen_at), updated_at=excluded.updated_at`);
  function noteGames(games) {
    const stamp = clock();
    try {
      db.transaction(() => {
        for (const g of games) {
          const winner = g.state === 'post' ? ((g.home.winner && g.home.id) || (g.away.winner && g.away.id) || null) : null;
          // "the moment the final was first seen" says how long ago it ended, so it is only believed when the game really can have just ended. A game first met as a final long after
          // it must have ended (a team's whole season schedule when it is first followed, or after a restart) gets its estimated end instead; otherwise every old game would read
          // as "finished a moment ago" and the widget would pop up, and a rotation hold on it, for the next half hour.
          const est = Date.parse(g.start) + (DURATION_MIN[g.kind] || 180) * MIN;
          const fin = g.state !== 'post' ? null : (Number.isFinite(est) && stamp - est > 60 * MIN ? est : stamp);
          upsertGame.run({ id: g.id, league: g.league, start: g.start, state: g.state, hid: g.home.id, hname: g.home.name, habbr: g.home.abbr, aid: g.away.id, aname: g.away.name, aabbr: g.away.abbr,
            hs: g.home.score, as: g.away.score, win: winner, fin, upd: stamp });
        }
      })();
    } catch (e) { say('could not note games: ' + (e && e.message)); }
  }
  function finalSeenAt(gameId) {
    const r = db.prepare('SELECT final_seen_at f FROM gh_games WHERE game_id = ?').get(gameId);
    return r && r.f ? Number(r.f) : null;
  }

  // ---- logos kept on this device only ----
  const logoDir = () => dataPath('team-logos');
  const logoFile = (league, id) => path.join(logoDir(), `${league}-${String(id).replace(/[^0-9a-z]/gi, '')}.png`);
  const hasLogo = (league, id) => { try { return fs.existsSync(logoFile(league, id)); } catch { return false; } };
  function withLogos(g) {
    for (const side of [g.home, g.away]) side.logoLocal = hasLogo(g.league, side.id) ? `/api/scores/logo/${g.league}/${side.id}` : '';
    return g;
  }

  // ---- what the widget asks for: everything on one call ----
  async function hub(wantLeagues) {
    const followed = getFollowed();
    const lg = new Set(followed.map((t) => t.league));
    for (const k of wantLeagues || []) if (LEAGUES[k]) lg.add(k);
    const out = { ok: true, enabled: enabled(), now: clock(), liveSec: liveSec(), followed, leagues: {}, teams: [], stale: false };
    if (!enabled()) return out;
    const clubs = followed.filter((t) => isSoccer(t.league));
    if (clubs.length) for (const cup of SOCCER_CUPS) { const ids = await cupIds(cup); if (clubs.some((c) => ids.has(c.id))) lg.add(cup); }
    const boards = await Promise.all([...lg].map(async (k) => [k, await scoreboard(k)]));
    const byTeam = new Map(followed.map((t) => [t.league + ':' + t.id, t]));
    const clubIds = new Set(clubs.map((t) => t.id));
    const todayIds = new Set();
    for (const [k, b] of boards) {
      if (b.stale) out.stale = true;
      out.leagues[k] = b.games.map((g) => {
        const mine = byTeam.has(k + ':' + g.home.id) || byTeam.has(k + ':' + g.away.id) || (isSoccer(k) && (clubIds.has(g.home.id) || clubIds.has(g.away.id)));
        todayIds.add(g.id);
        return { ...withLogos(g), followed: mine, finalSeenAt: g.state === 'post' ? finalSeenAt(g.id) : null };
      });
    }
    out.updatedAt = Math.max(0, ...boards.map(([, b]) => b.at || 0));
    const sched = await Promise.all(followed.map(async (t) => [t, await teamGames(t)]));
    for (const [t, s] of sched) {
      const board = boards.find(([k]) => k === t.league);
      const bye = !!(board && board[1].bye && board[1].bye.has(t.id));
      const games = s.games || [];
      const next = games.find((g) => g.state === 'pre' || g.state === 'in') || null;
      const recent = games.filter((g) => g.state === 'post').slice(-8).reverse();
      out.teams.push({
        ...t, record: s.record || '', standing: s.standing || '', bye,
        next: next ? { ...withLogos(next), followed: true } : null,
        upcoming: games.filter((g) => g.state === 'pre' || g.state === 'in').slice(0, 10).map((g) => ({ ...withLogos(g), followed: true })),
        recent: recent.map((g) => ({ ...withLogos(g), followed: true, finalSeenAt: finalSeenAt(g.id) })),
        scheduleFailed: !!s.failed,
      });
    }
    settleOldPicks().catch(() => {});
    maybeAutoLogos(out);
    return out;
  }

  app.get('/api/scores/sample', (req, res) => res.json(sampleHub(clock())));

  app.get('/api/scores/leagues', (req, res) => res.json({ leagues: LEAGUE_KEYS.map((k) => ({ key: k, name: LEAGUES[k].name, sport: LEAGUES[k].sport })) }));

  app.get('/api/scores/hub', async (req, res) => {
    const want = String(req.query.leagues || '').split(',').map((s) => s.trim()).filter((s) => LEAGUES[s]);
    try { res.json(await hub(want)); } catch (e) { say('hub: ' + (e && e.message)); res.json({ ok: false, enabled: enabled(), followed: getFollowed(), leagues: {}, teams: [], stale: true }); }
  });

  app.get('/api/scores/teams', async (req, res) => {
    const k = String(req.query.league || '');
    if (!LEAGUES[k]) return res.status(400).json({ error: 'That league is not supported.' });
    const q = String(req.query.q || '').trim().toLowerCase();
    let teams = await teamList(k);
    if (q) teams = teams.filter((t) => (t.name + ' ' + t.abbr).toLowerCase().includes(q));
    res.json({ league: k, teams: teams.slice(0, 80).map((t) => ({ ...t, logoLocal: hasLogo(k, t.id) ? `/api/scores/logo/${k}/${t.id}` : '' })) });
  });

  // The choices a tablet tile offers, as plain lists (the tablet editors fill a select from a list): the followed teams, or every league.
  app.get('/api/scores/choices', (req, res) => {
    if (req.query.what === 'leagues') return res.json(LEAGUE_KEYS.map((k) => ({ key: k, name: LEAGUES[k].name })));
    res.json(getFollowed().map((t) => ({ league: t.league, id: t.id, name: t.name || t.short || t.abbr || t.id })));
  });

  // Which games the family pick'em offers (Settings > Game Hub > Pick'em games): by default every game in the leagues of the teams you follow. pickLeagues narrows it to some of those
  // leagues (empty = all of them), pickOnlyMine to the games that have a followed team in them. pickChoices are the leagues that can be ticked: the followed teams' leagues, and the European
  // cups when a club is followed.
  function getPick() {
    let v = {}; try { v = JSON.parse(getSetting('gh_pick') || '{}') || {}; } catch {}
    return { leagues: Array.isArray(v.leagues) ? v.leagues.filter((k) => LEAGUES[k]) : [], onlyMine: v.onlyMine === true };
  }
  function pickChoices() {
    const f = getFollowed(), keys = new Set(f.map((t) => t.league));
    if (f.some((t) => isSoccer(t.league))) SOCCER_CUPS.forEach((k) => keys.add(k));
    return [...keys].filter((k) => LEAGUES[k]).map((k) => ({ key: k, name: LEAGUES[k].name }));
  }
  const followedPayload = () => ({ followed: getFollowed(), enabled: enabled(), liveSec: liveSec(), pick: getPick(), pickChoices: pickChoices() });
  app.get('/api/scores/followed', (req, res) => res.json(followedPayload()));
  app.put('/api/scores/followed', (req, res) => {
    const body = req.body || {};
    if (body.enabled !== undefined) setSetting('gh_enabled', body.enabled === false || body.enabled === '0' || body.enabled === 0 ? '0' : '1');
    if (body.followed !== undefined) {
      const list = cleanFollowed(body.followed);
      if (!list) return res.status(400).json({ error: 'followed must be a list of teams.' });
      setSetting('gh_followed', JSON.stringify(list));
      autoLogos.at = 0; autoLogos.wait = 10 * MIN;                // a newly followed team's logos are wanted at the next answer, not after the last try's wait
    }
    if (body.liveSec !== undefined) {
      const n = Number(body.liveSec);
      if (!LIVE_SECS.includes(n)) return res.status(400).json({ error: 'Pick 10, 15, 20, 30 or 60 seconds.' });
      setSetting('gh_live_sec', String(n));
    }
    if (body.pickLeagues !== undefined || body.pickOnlyMine !== undefined) {
      const cur = getPick();
      const leagues = Array.isArray(body.pickLeagues) ? [...new Set(body.pickLeagues.map(String).filter((k) => LEAGUES[k]))] : cur.leagues;
      setSetting('gh_pick', JSON.stringify({ leagues, onlyMine: body.pickOnlyMine === undefined ? cur.onlyMine : body.pickOnlyMine === true }));
    }
    try { broadcastUpdate && broadcastUpdate('settings'); } catch {}
    res.json({ ok: true, ...followedPayload() });
  });

  // ---- game day: which screens switch to which display while a followed team plays (the screen itself does the switching; see js/display/19-gameday.js) ----
  // gh_gameday = { leadMin, lingerMin, screens: { <screen device id>: <display slug> } }
  function getGameday() {
    let v = {}; try { v = JSON.parse(getSetting('gh_gameday') || '{}') || {}; } catch {}
    const num = (x, d, max) => { const n = Number(x); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : d; };
    const screens = {};
    if (v.screens && typeof v.screens === 'object') for (const [id, slug] of Object.entries(v.screens)) if (/^[\w.-]{1,80}$/.test(id) && /^[\w.-]{1,60}$/.test(String(slug))) screens[id] = String(slug);
    return { leadMin: num(v.leadMin, 60, 1440), lingerMin: num(v.lingerMin, 30, 1440), screens };
  }
  app.get('/api/scores/gameday', async (req, res) => {
    if (isSlave()) {
      const base = hostBaseURL && hostBaseURL();
      try { const r = await fetchWithTimeout(base + req.originalUrl, { timeoutMs: 6000 }); return res.status(r.status).json(await r.json()); } catch { return res.json({ ok: false, enabled: false, leadMin: 60, lingerMin: 30, screens: {} }); }
    }
    res.json({ ok: true, enabled: enabled(), ...getGameday() });
  });
  app.put('/api/scores/gameday', (req, res) => {
    const b = req.body || {};
    const cur = getGameday();
    if (b.screens !== undefined && (typeof b.screens !== 'object' || b.screens === null || Array.isArray(b.screens))) return res.status(400).json({ error: 'screens must be a list of screen and display pairs.' });
    const next = { leadMin: b.leadMin !== undefined ? b.leadMin : cur.leadMin, lingerMin: b.lingerMin !== undefined ? b.lingerMin : cur.lingerMin, screens: b.screens !== undefined ? b.screens : cur.screens };
    setSetting('gh_gameday', JSON.stringify(next));
    const saved = getGameday();
    try { broadcastUpdate && broadcastUpdate('settings'); } catch {}
    res.json({ ok: true, ...saved });
  });

  // ---- calendar feed of the followed teams' games (subscribe to it from Settings, or add it as an iCal feed) ----
  // ?team=<league>:<id> (one or more, comma separated) limits the feed to those teams, so each team can be its own calendar; a team that is not followed gives an empty calendar
  const teamKey = (t) => t.league + ':' + t.id;
  const TEAM_PARAM = /^[a-z0-9]+:[\w.-]{1,40}$/i;
  app.get('/api/scores/calendar.ics', async (req, res) => {
    let followed = getFollowed();
    const want = String(req.query.team || '').split(',').map((s) => s.trim()).filter((s) => TEAM_PARAM.test(s));
    if (String(req.query.team || '')) followed = followed.filter((t) => want.includes(teamKey(t)));    // a team that cannot be read means no games, never everyone's
    const seen = new Set(); const games = [];
    const sched = enabled() ? await Promise.all(followed.map((t) => teamGames(t))) : [];
    for (const s of sched) for (const g of s.games || []) if (!seen.has(g.id)) { seen.add(g.id); games.push(g); }
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.send(buildCalendar(games, want.length === 1 && followed.length === 1 ? (followed[0].short || followed[0].name) + ' games' : ''));
  });

  // the address this server can fetch its own feed from (the Calendars tab's "add a calendar feed" takes an address the server itself opens); ?team=<league>:<id> gives one team's feed
  app.get('/api/scores/calendar-url', (req, res) => {
    const team = String(req.query.team || '');
    res.json({ url: `http://127.0.0.1:${process.env.PORT || 3000}/api/scores/calendar.ics` + (TEAM_PARAM.test(team) ? '?team=' + team : '') });
  });

  // ---- logos ----
  app.get('/api/scores/logo/:league/:id', (req, res) => {
    const { league, id } = req.params;
    if (!LEAGUES[league] || !/^[0-9a-z]+$/i.test(id) || !hasLogo(league, id)) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('png').send(fs.readFileSync(logoFile(league, id)));
  });
  app.get('/api/scores/logos/status', (req, res) => {
    let count = 0; try { count = fs.readdirSync(logoDir()).filter((f) => f.endsWith('.png')).length; } catch {}
    res.json({ count, auto: getSetting('gh_logos') !== '0' });
  });
  // Fetches the logos this device is missing from ESPN's own address into this device's own folder: EVERY team of each league a team is followed in, for leagues of up to 100 teams (so a new season, a team that was not on
  // the schedule yet, or the whole scoreboard never lacks a logo), plus the opponents on the followed teams' schedules (a college team's non-league opponents) and today's games in their leagues.
  const LEAGUE_WIDE_MAX = 100;                                   // a league with more teams than this is not downloaded whole
  async function downloadLogos() {
    const wanted = new Map();                                  // league-id -> logo url
    const add = (league, t) => { if (t && t.id && t.logo) wanted.set(league + '-' + t.id, { league, id: t.id, url: t.logo }); };
    const followed = getFollowed();
    const leaguesDone = new Set();
    for (const f of followed) {
      const list = await teamList(f.league);
      add(f.league, list.find((t) => t.id === f.id));
      if (!leaguesDone.has(f.league)) { leaguesDone.add(f.league); if (list.length <= LEAGUE_WIDE_MAX) for (const t of list) add(f.league, t); }   // college leagues list 360-760 teams (~60 KB each): they get the schedule's opponents and the day's games instead
      const s = await teamGames(f);
      for (const g of (s.games || []).slice(0, 40)) { add(g.league, g.home); add(g.league, g.away); }
    }
    for (const [k, c] of sbCache) for (const g of c.games) { if (mineIds(k).size) { add(k, g.home); add(k, g.away); } }
    let done = 0, failed = 0, skipped = 0;
    fs.mkdirSync(logoDir(), { recursive: true });
    const items = [...wanted.values()].slice(0, 600);                 // the followed teams and their leagues come first, so the cap only ever trims the day's games
    let i = 0;
    async function worker() {
      while (i < items.length) {
        const it = items[i++];
        if (hasLogo(it.league, it.id)) { skipped++; continue; }
        try {
          const u = new (require('url').URL)(it.url);
          if (u.protocol !== 'https:' || u.hostname !== LOGO_HOST || !/.png$/i.test(u.pathname)) throw new Error('not an ESPN logo address');
          const r = await fetchWithTimeout(u.toString(), { headers: { 'User-Agent': 'PiazzaHQ/1.0' }, timeoutMs: 8000 });
          if (r.status !== 200) throw new Error('HTTP ' + r.status);
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 1.5 * 1024 * 1024 || buf.length < 100 || buf.slice(1, 4).toString() !== 'PNG') throw new Error('not a PNG picture');
          fs.writeFileSync(logoFile(it.league, it.id), buf);
          done++;
        } catch (e) { failed++; say('logo ' + it.league + '-' + it.id + ': ' + (e && e.message)); }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    return { ok: true, downloaded: done, alreadyHad: skipped, failed, total: items.length };
  }
  // Following a team means agreeing that its logos (and its opponents') are fetched from ESPN, so each device fetches the ones IT is missing by itself, in the background, with no button:
  // a second screen, a Pi in another room, a newly followed team. Quiet when nothing is missing; at most one try every 10 minutes, and an hour after a try that fetched nothing.
  // "Remove them" in Settings turns it off for the household (gh_logos = 0, which syncs to every device); "Download team logos" turns it on again.
  const autoLogos = { at: 0, running: false, wait: 10 * MIN };
  function logosMissing(out) {
    const miss = (t) => t && t.id && t.logo && !t.logoLocal;
    for (const k of Object.keys(out.leagues)) for (const g of out.leagues[k]) if (miss(g.home) || miss(g.away)) return true;
    for (const t of out.teams) for (const g of [t.next, ...(t.upcoming || []), ...(t.recent || [])]) if (g && (miss(g.home) || miss(g.away))) return true;
    return false;
  }
  function maybeAutoLogos(out) {
    if (getSetting('gh_logos') === '0' || autoLogos.running || clock() - autoLogos.at < autoLogos.wait || !logosMissing(out)) return;
    autoLogos.running = true; autoLogos.at = clock();
    downloadLogos().then((r) => {
      autoLogos.wait = r.downloaded ? 10 * MIN : 60 * MIN;
      if (r.downloaded) { try { broadcastUpdate && broadcastUpdate('scores'); } catch {} }
    }).catch((e) => { autoLogos.wait = 60 * MIN; say('automatic logo download: ' + (e && e.message)); }).finally(() => { autoLogos.running = false; });
  }
  app.post('/api/scores/logos/download', async (req, res) => {
    try {
      const r = await downloadLogos();
      setSetting('gh_logos', '1');                              // switches the automatic fetching back on if Remove had turned it off (see maybeAutoLogos)
      res.json(r);
    } catch (e) { say('logo download: ' + (e && e.message)); res.status(502).json({ error: 'Could not download the logos right now.' }); }
  });
  app.delete('/api/scores/logos', (req, res) => {
    let removedCount = 0;
    try { for (const f of fs.readdirSync(logoDir())) if (f.endsWith('.png')) { fs.unlinkSync(path.join(logoDir(), f)); removedCount++; } } catch {}
    setSetting('gh_logos', '0');                                // removing them is a choice: no device fetches them again by itself
    res.json({ ok: true, removed: removedCount });
  });

  // ---- family pick'em ----
  const WEEK_MS = 7 * 24 * 60 * MIN;
  async function settleOldPicks() {
    if (!enabled() || isSlave()) return;
    const nowMs = clock();
    if (settleOldPicks.last && nowMs - settleOldPicks.last < 10 * MIN) return;
    settleOldPicks.last = nowMs;
    const rows = db.prepare(`SELECT g.* FROM gh_games g WHERE g.state != 'post' AND g.game_id IN (SELECT game_id FROM gh_picks) LIMIT 40`).all();
    for (const g of rows) {
      const startMs = Date.parse(g.start_time);
      if (!Number.isFinite(startMs) || nowMs - startMs < 5 * 60 * MIN) continue;
      const L = LEAGUES[g.league]; if (!L) continue;
      try {
        const raw = await espn(`${ESPN}/${L.sport}/${L.league}/summary?event=${encodeURIComponent(g.game_id.split(':')[1])}`);
        const comp = raw && raw.header && raw.header.competitions && raw.header.competitions[0];
        if (!comp) continue;
        const ev = { id: g.game_id.split(':')[1], date: g.start_time, season: raw.header.season, competitions: [{ ...comp, status: comp.status }] };
        const ng = normEvent(ev, g.league);
        if (ng) noteGames([ng]);
      } catch (e) { say('settle ' + g.game_id + ': ' + (e && e.message)); }
    }
  }
  function profileRows() { try { return db.prepare('SELECT id, name, color, avatar FROM profiles ORDER BY sort, id').all(); } catch { return []; } }
  // A pick'em week runs Tuesday to Monday on this device's clock, so one NFL week (Thursday night to Monday night) never straddles two of them.
  function weekStartOf(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 5) % 7)); return d.getTime(); }
  function leaderboard(sinceMs, untilMs) {
    const profiles = profileRows();
    const rows = db.prepare(`SELECT p.profile_id, p.pick_team_id, g.state, g.winner_id, g.start_time FROM gh_picks p JOIN gh_games g ON g.game_id = p.game_id`).all();
    const board = new Map(profiles.map((p) => [p.id, { profile_id: p.id, name: p.name, color: p.color, avatar: p.avatar, correct: 0, wrong: 0, pending: 0 }]));
    for (const r of rows) {
      const b = board.get(r.profile_id); if (!b) continue;
      const ms = Date.parse(r.start_time);
      if (sinceMs && ms < sinceMs) continue;
      if (untilMs && ms >= untilMs) continue;
      if (r.state === 'post' && r.winner_id) { if (r.pick_team_id === r.winner_id) b.correct++; else b.wrong++; } else if (r.state !== 'post') b.pending++;
    }
    return [...board.values()].sort((a, b) => b.correct - a.correct || a.wrong - b.wrong || a.name.localeCompare(b.name));
  }
  // Who won each finished week: the most right picks; a tie goes to whoever guessed closest to the total points of the week's tiebreaker game, and a tie after that is shared.
  // A week is settled once it is over and its picked games are final (or it ended two days ago).
  function weekResults() {
    const nowMs = clock(), cur = weekStartOf(nowMs);
    const rows = db.prepare(`SELECT p.profile_id pid, p.pick_team_id pick, g.state, g.winner_id win, g.start_time st FROM gh_picks p JOIN gh_games g ON g.game_id = p.game_id`).all();
    const weeks = new Map();
    for (const r of rows) {
      const ms = Date.parse(r.st); if (!Number.isFinite(ms)) continue;
      const ws = weekStartOf(ms); if (ws >= cur) continue;
      let w = weeks.get(ws); if (!w) weeks.set(ws, w = { open: false, by: new Map() });
      if (r.state !== 'post') { w.open = true; continue; }
      if (!r.win) continue;
      w.by.set(r.pid, (w.by.get(r.pid) || 0) + (r.pick === r.win ? 1 : 0));
    }
    const out = [];
    for (const [ws, w] of weeks) {
      if (w.open && nowMs < ws + WEEK_MS + 2 * 24 * 60 * MIN) continue;
      const max = Math.max(0, ...w.by.values());
      if (max <= 0) continue;
      let winners = [...w.by].filter(([, n]) => n === max).map(([pid]) => pid), byTiebreak = false;
      if (winners.length > 1) {
        const guesses = db.prepare('SELECT profile_id pid, game_id gid, guess FROM gh_tiebreaks WHERE week_start = ?').all(ws).filter((x) => winners.includes(x.pid));
        const count = new Map(); for (const x of guesses) count.set(x.gid, (count.get(x.gid) || 0) + 1);
        const top = [...count].sort((a, b) => b[1] - a[1])[0];
        const g = top && db.prepare('SELECT * FROM gh_games WHERE game_id = ?').get(top[0]);
        if (g && g.state === 'post' && g.home_score != null && g.away_score != null) {
          const total = Number(g.home_score) + Number(g.away_score);
          const diff = new Map(guesses.filter((x) => x.gid === g.game_id).map((x) => [x.pid, Math.abs(x.guess - total)]));
          if (diff.size) { const best = Math.min(...diff.values()), before = winners.length; winners = winners.filter((pid) => diff.get(pid) === best); byTiebreak = winners.length < before; }
        }
      }
      out.push({ start: ws, winners, correct: max, byTiebreak, shared: winners.length > 1 });
    }
    return out.sort((a, b) => b.start - a.start);
  }
  // asId is the person looking: until a game locks only their own pick and tiebreaker guess are sent, so nobody can copy; everyone can see who has picked.
  async function pickemPayload(asId) {
    const nowMs = clock();
    const h = await hub();
    const pool = new Map();
    const pk = getPick(), lg = pk.leagues.length ? new Set(pk.leagues) : null;
    const take = (g) => { if (!g || (lg && !lg.has(g.league)) || (pk.onlyMine && !g.followed)) return; const ms = Date.parse(g.start); if (Number.isFinite(ms) && ms > nowMs - 4 * 24 * 60 * MIN && ms < nowMs + 8 * 24 * 60 * MIN) pool.set(g.id, g); };
    for (const k of Object.keys(h.leagues)) for (const g of h.leagues[k]) take(g);
    for (const tm of h.teams) { if (tm.next) take(tm.next); for (const g of tm.recent) take(g); }
    const picks = db.prepare('SELECT profile_id, game_id, pick_team_id FROM gh_picks').all();
    const games = [...pool.values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).map((g) => {
      const mine = {}, picked = [];
      const locked = g.state !== 'pre' || Date.parse(g.start) <= nowMs;
      for (const p of picks) if (p.game_id === g.id) { picked.push(p.profile_id); if (locked || p.profile_id === asId) mine[p.profile_id] = p.pick_team_id; }
      return { ...g, locked, picks: mine, picked, followed: !!g.followed };
    });
    // the tiebreaker is the last game of this week: everyone guesses its total points
    const cur = weekStartOf(nowMs);
    const inWeek = games.filter((g) => { const ms = Date.parse(g.start); return ms >= cur && ms < cur + WEEK_MS; });
    const last = inWeek.length > 1 ? inWeek[inWeek.length - 1] : null;
    let tiebreak = null;
    if (last) {
      const rows = db.prepare('SELECT profile_id pid, guess FROM gh_tiebreaks WHERE week_start = ? AND game_id = ?').all(cur, last.id);
      const guesses = {}; for (const r of rows) if (last.locked || r.pid === asId) guesses[r.pid] = r.guess;
      tiebreak = { game_id: last.id, locked: last.locked, guesses, guessed: rows.map((r) => r.pid) };
    }
    const results = weekResults(), won = new Map();
    for (const r of results) for (const pid of r.winners) won.set(pid, (won.get(pid) || 0) + 1);
    const season = leaderboard(0).map((r) => ({ ...r, weeksWon: won.get(r.profile_id) || 0 }));
    return { ok: true, profiles: profileRows(), games, week: leaderboard(cur, cur + WEEK_MS), season, weekStart: cur, weeks: results.slice(0, 8), tiebreak, stale: h.stale, enabled: h.enabled };
  }
  async function proxyGetToHost(req, res) {
    const base = hostBaseURL && hostBaseURL();
    if (!base) return res.json({ ok: false, error: 'No host address known.', profiles: [], games: [], week: [], season: [] });
    try {
      const r = await fetchWithTimeout(base + req.originalUrl, { timeoutMs: 8000 });
      res.status(r.status).json(await r.json());
    } catch (e) { res.json({ ok: false, error: 'Could not reach the host.', profiles: [], games: [], week: [], season: [] }); }
  }
  app.get('/api/scores/pickem', async (req, res) => {
    if (isSlave()) return proxyGetToHost(req, res);
    try { res.json(await pickemPayload(Number(req.query.as) || 0)); } catch (e) { say('pickem: ' + (e && e.message)); res.json({ ok: false, profiles: [], games: [], week: [], season: [] }); }
  });
  app.post('/api/scores/pickem/pick', (req, res) => {
    const b = req.body || {};
    const profileId = Number(b.profile_id);
    const game = db.prepare('SELECT * FROM gh_games WHERE game_id = ?').get(String(b.game_id || ''));
    if (!Number.isInteger(profileId) || !db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(profileId)) return res.status(400).json({ error: 'Pick who is choosing first.' });
    if (!game) return res.status(404).json({ error: 'That game is not on the list any more.' });
    if (game.state !== 'pre' || Date.parse(game.start_time) <= clock()) return res.status(409).json({ error: 'That game has started, so picks are locked.' });
    const team = String(b.team_id || '');
    if (team !== game.home_id && team !== game.away_id) return res.status(400).json({ error: 'Pick one of the two teams.' });
    db.prepare(`INSERT INTO gh_picks (profile_id, game_id, pick_team_id, made_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(profile_id, game_id) DO UPDATE SET pick_team_id = excluded.pick_team_id, made_at = excluded.made_at`).run(profileId, game.game_id, team, clock());
    try { broadcastUpdate && broadcastUpdate('scores'); } catch {}
    res.json({ ok: true });
  });
  app.delete('/api/scores/pickem/pick', (req, res) => {
    const b = req.body || {};
    const game = db.prepare('SELECT * FROM gh_games WHERE game_id = ?').get(String(b.game_id || ''));
    if (game && (game.state !== 'pre' || Date.parse(game.start_time) <= clock())) return res.status(409).json({ error: 'That game has started, so picks are locked.' });
    db.prepare('DELETE FROM gh_picks WHERE profile_id = ? AND game_id = ?').run(Number(b.profile_id), String(b.game_id || ''));
    try { broadcastUpdate && broadcastUpdate('scores'); } catch {}
    res.json({ ok: true });
  });

  app.post('/api/scores/pickem/tiebreak', (req, res) => {
    const b = req.body || {};
    const profileId = Number(b.profile_id);
    const game = db.prepare('SELECT * FROM gh_games WHERE game_id = ?').get(String(b.game_id || ''));
    if (!Number.isInteger(profileId) || !db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(profileId)) return res.status(400).json({ error: 'Pick who is choosing first.' });
    if (!game) return res.status(404).json({ error: 'That game is not on the list any more.' });
    if (game.state !== 'pre' || Date.parse(game.start_time) <= clock()) return res.status(409).json({ error: 'That game has started, so guesses are locked.' });
    const guess = Number(b.guess);
    if (!Number.isInteger(guess) || guess < 0 || guess > 500) return res.status(400).json({ error: 'Guess a whole number of total points.' });
    db.prepare(`INSERT INTO gh_tiebreaks (profile_id, week_start, game_id, guess, made_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(profile_id, week_start) DO UPDATE SET game_id = excluded.game_id, guess = excluded.guess, made_at = excluded.made_at`).run(profileId, weekStartOf(Date.parse(game.start_time)), game.game_id, guess, clock());
    try { broadcastUpdate && broadcastUpdate('scores'); } catch {}
    res.json({ ok: true });
  });
  app.delete('/api/scores/pickem/tiebreak', (req, res) => {
    const b = req.body || {};
    const game = db.prepare('SELECT * FROM gh_games WHERE game_id = ?').get(String(b.game_id || ''));
    if (!game) return res.json({ ok: true });
    if (game.state !== 'pre' || Date.parse(game.start_time) <= clock()) return res.status(409).json({ error: 'That game has started, so guesses are locked.' });
    db.prepare('DELETE FROM gh_tiebreaks WHERE profile_id = ? AND week_start = ? AND game_id = ?').run(Number(b.profile_id), weekStartOf(Date.parse(game.start_time)), game.game_id);
    try { broadcastUpdate && broadcastUpdate('scores'); } catch {}
    res.json({ ok: true });
  });

  return { normEvent, normScoreboard, normTeams, buildCalendar, LEAGUES, getGameday, hub, scoreboard, schedule, getFollowed, cleanFollowed, ttlFor, pickemPayload, leaderboard, weekResults, weekStartOf, noteGames, finalSeenAt };
};
module.exports.sampleHub = sampleHub; module.exports.normEvent = normEvent; module.exports.normScoreboard = normScoreboard; module.exports.normTeams = normTeams; module.exports.buildCalendar = buildCalendar; module.exports.LEAGUES = LEAGUES;
