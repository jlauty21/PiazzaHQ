// Game Hub, Live Edit side: the widget's options on the wall display itself (tap the widget, then More Settings), the same fields as the control app's panel in js/app/16-gamehub.js.
// The lists (leagues, views) come from js/shared/gamehub-options.js, so the two panels offer the same choices. Which teams a household follows is set once in the app (Settings > Game Hub).
// Every change goes straight onto the widget (rerenderSingleWidget) and into the layout (scheduleLayoutSave), like the other Live Edit panels.

function renderGameHubAdvancedSettings(w, followed) {
  const esc = (s) => escapeHtmlD(String(s));
  const sel = (id, opts, cur) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const tog = (id, label, on) => `<div class="was-toggle-row"><label>${label}</label><input type="checkbox" id="${id}" ${on ? 'checked' : ''}></div>`;
  const onD = (v, d) => (v === undefined || v === null ? d : !!v);
  const leagues = Array.isArray(w.ghLeagues) ? w.ghLeagues : [];
  const cur = Array.isArray(w.ghTeams) && w.ghTeams.length ? w.ghTeams : (w.ghTeam ? [w.ghTeam] : []);
  const fontPx = w.ghFontPx || 20, count = w.ghCount || 6;
  const open = _ghEditOpenSection;
  const teams = followed.length
    ? followed.map((t) => { const k = t.league + ':' + t.id; return `<label class="gh-ed-check"><input type="checkbox" class="gh-ed-tm" value="${esc(k)}" ${cur.includes(k) ? 'checked' : ''}>${esc(t.name)}</label>`; }).join('')
    : '<span class="was-hint">Follow a team in the app first (Settings, Game Hub).</span>';
  const leagueList = GH_LEAGUE_GROUPS.map(([g, list]) => `<details class="gh-ed-lg"${list.some(([k]) => leagues.includes(k)) ? ' open' : ''}><summary>${esc(g)}</summary><div class="gh-ed-checks">${list.map(([k, n]) => `<label class="gh-ed-check"><input type="checkbox" class="gh-ed-league" value="${k}" ${leagues.includes(k) ? 'checked' : ''}>${esc(n)}</label>`).join('')}</div></details>`).join('');
  const showInner = `
    <div class="was-row"><label>View</label>${sel('gh-ed-view', GH_VIEWS, w.ghView || 'live')}</div>
    <div class="was-row"><label>Teams ${infoBtn('Leave all unticked to use every team you follow. Tick some to limit this widget to them. With a rotation it can stay on this widget while one of them (or a game in a league ticked below) is playing.')}</label><div class="gh-ed-checks" id="gh-ed-teams">${teams}</div></div>
    <div class="was-row"><label>Also watch these leagues ${infoBtn('Any game in a ticked league also counts as a game on for this widget, and fills the scoreboard. Leave all unticked to use only your teams. To list every game in them, turn off Scoreboard: only my teams.')}</label>${leagueList}</div>
    ${tog('gh-ed-onlyf', 'Scoreboard: only my teams', onD(w.ghOnlyFollowed, true))}
    <div class="was-row"><label>How many rows</label><div class="was-range-row"><input type="range" id="gh-ed-count" min="1" max="12" step="1" value="${count}"><span class="was-range-val" id="gh-ed-count-val">${count}</span></div></div>
    <div class="was-row"><label>Pick'em standings</label>${sel('gh-ed-board', [['week', 'This week'], ['season', 'Season']], w.ghPickBoard || 'week')}</div>`;
  const whenInner = `
    <div class="was-row"><label>Show it ${infoBtn('Only on game days keeps the wall clear until a followed team plays. It appears before the game starts, follows the game, and steps back after the final. Put it in a rotating group and it takes that spot only while there is a game.')}</label>
      ${sel('gh-ed-vis', [['today', 'Only on a day a followed team plays'], ['live', 'Only around game time'], ['always', 'Always']], w.ghVisibility || 'today')}</div>
    <div id="gh-ed-timing">
      <div class="was-row"><label>Start showing (minutes before the game starts)</label><input type="number" id="gh-ed-lead" min="0" max="1440" step="15" value="${w.ghLeadMin === undefined ? 120 : w.ghLeadMin}"></div>
      <div class="was-row"><label>Keep the final score up for (minutes)</label><input type="number" id="gh-ed-linger" min="0" max="1440" step="5" value="${w.ghLingerMin === undefined ? 30 : w.ghLingerMin}"></div>
    </div>`;
  const detailsInner = `
    ${tog('gh-ed-record', 'Team records', onD(w.ghRecord, true))}${tog('gh-ed-rank', 'College rankings', onD(w.ghRank, true))}${tog('gh-ed-venue', 'Stadium and city', onD(w.ghVenue, true))}${tog('gh-ed-tv', 'TV channel', onD(w.ghTv, true))}
    ${tog('gh-ed-odds', 'Betting line (off by default)', onD(w.ghOdds, false))}${tog('gh-ed-last', 'Last play', onD(w.ghLastPlay, true))}${tog('gh-ed-winp', 'Win probability bar', onD(w.ghWinProb, true))}
    ${tog('gh-ed-ghost', 'Faded team logos behind the card', onD(w.ghGhost, true))}${tog('gh-ed-colors', 'Team colors', onD(w.ghColors, true))}${tog('gh-ed-upd', 'Show when it last updated', onD(w.ghUpdated, true))}${tog('gh-ed-fit', 'Shrink the card to fit a small box', onD(w.ghFit, true))}${tog('gh-ed-tapcycle', 'Tap the card to switch games', onD(w.ghTapCycle, true))}`;
  const alertsInner = `
    <div class="was-row"><label>Announce a score ${infoBtn('When a team you follow scores (a touchdown, a goal, a run) or its game ends, the widget can flash the score, drop a banner in the team\x27s color, or take over the whole screen for a moment. Basketball is left out because it scores every half minute. The scores come from ESPN a few seconds after the play, so use Wait for the TV if the screen would otherwise give a play away early.')}</label>
      ${sel('gh-ed-alert', [['off', 'Off'], ['flash', 'Flash the score'], ['banner', 'Banner'], ['full', 'Full screen']], w.ghAlert || 'off')}</div>
    <div id="gh-ed-alert-more">
      <div class="was-row"><label>It stays up for</label>${sel('gh-ed-alert-sec', [[4, '4 seconds'], [8, '8 seconds'], [15, '15 seconds']], w.ghAlertSec || 8)}</div>
      <div class="was-row"><label>Wait for the TV ${infoBtn('Holds everything on this widget back by this long, so the wall does not show a play before the TV broadcast does. A TV can run a minute or more behind.')}</label>${sel('gh-ed-alert-delay', [[0, 'No wait'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes']], w.ghAlertDelay || 0)}</div>
      ${tog('gh-ed-alert-sound', 'Short chime with the announcement', onD(w.ghAlertSound, false))}
    </div>`;
  const lookInner = `
    <div class="was-row"><label>Check for new scores while a game is on</label>${sel('gh-ed-refresh', [['', 'As set in Settings'], [10, 'Every 10 seconds'], [20, 'Every 20 seconds'], [30, 'Every 30 seconds'], [60, 'Every minute']], w.ghRefreshSec || '')}</div>
    <div class="was-row"><label>Font Size (px)</label><div class="was-range-row"><input type="range" id="gh-ed-font" min="8" max="64" step="1" value="${fontPx}"><span class="was-range-val" id="gh-ed-font-val">${fontPx}px</span></div></div>`;
  return `
    <p class="was-hint" id="gh-ed-hint" style="margin:0 0 12px">${esc(ghEditHint(w))}</p>
    <div id="gh-settings-acc">
      ${accordionSection({ id: 'show', icon: phqIco('trophy'), label: 'What to show', sub: 'View, teams, leagues', inner: showInner }, open === 'show')}
      ${accordionSection({ id: 'when', icon: phqIco('clock'), label: 'When it appears', sub: 'Game days and game time', inner: whenInner }, open === 'when')}
      ${accordionSection({ id: 'details', icon: phqIco('tasks'), label: 'Details on the card', sub: 'Records, venue, last play and more', inner: detailsInner }, open === 'details')}
      ${accordionSection({ id: 'alerts', icon: phqIco('megaphone'), label: 'Score announcements', sub: 'Flash, banner or full screen', inner: alertsInner }, open === 'alerts')}
      ${accordionSection({ id: 'look', icon: phqIco('palette'), label: 'Look and updates', sub: 'Refresh rate and text size', inner: lookInner }, open === 'look')}
    </div>
    <p class="was-hint">Teams, team logos and the calendar are set once in Settings › Game Hub, for every screen.</p>
    <p class="was-hint">${esc(GH_DISCLAIMER)}</p>`;
}

let _ghEditOpenSection = 'show';
// the one line that says what this widget does around a game (the control app's panel says the same)
function ghEditHint(w) {
  const vis = w.ghVisibility || 'today';
  const a = vis === 'always' ? 'This widget is always on the wall.' : vis === 'live' ? 'It appears from shortly before a game until a little after the final.' : 'It appears only on a day one of its teams plays.';
  const b = w.rotGroup ? (w.rotHold === true ? 'In its rotation it stays on while a game is on.' : 'In its rotation it takes its turn like any other widget.') : '';
  return a + ' ' + (b ? b + ' ' : '') + 'Switching a whole screen is set in Settings › Game Hub › Game day.';
}

function wireGameHubAdvancedSettings(w) {
  const $ = (id) => document.getElementById(id);
  const commit = () => { rerenderSingleWidget(w.id); scheduleLayoutSave(); };
  // an option at its default is left out of the layout, so the saved layout stays small and older displays read it the same
  const set = (k, v, dflt) => { if (v === dflt) delete w[k]; else w[k] = v; commit(); };
  const bool = (id, k, dflt) => { const el = $(id); if (el) el.addEventListener('change', (e) => set(k, e.target.checked, dflt)); };
  wireAccordion('gh-settings-acc');
  document.querySelectorAll('#gh-settings-acc .acc-head').forEach((b) => b.addEventListener('click', () => { _ghEditOpenSection = b.dataset.accToggle; }));
  const syncTiming = () => { const t = $('gh-ed-timing'); if (t) t.style.display = $('gh-ed-vis').value === 'always' ? 'none' : ''; };
  const syncAlert = () => { const m = $('gh-ed-alert-more'); if (m) m.style.display = $('gh-ed-alert').value === 'off' ? 'none' : ''; };
  const hint = () => { const el = $('gh-ed-hint'); if (el) el.textContent = ghEditHint(w); };
  $('gh-ed-view').addEventListener('change', (e) => { w.ghView = e.target.value; commit(); });
  $('gh-ed-vis').addEventListener('change', (e) => { w.ghVisibility = e.target.value; syncTiming(); hint(); commit(); });
  syncTiming();
  $('gh-ed-lead').addEventListener('input', (e) => { const n = parseInt(e.target.value, 10); if (Number.isFinite(n)) { w.ghLeadMin = Math.max(0, Math.min(1440, n)); commit(); } });
  $('gh-ed-linger').addEventListener('input', (e) => { const n = parseInt(e.target.value, 10); if (Number.isFinite(n)) { w.ghLingerMin = Math.max(0, Math.min(1440, n)); commit(); } });
  document.querySelectorAll('.gh-ed-league').forEach((c) => c.addEventListener('change', () => {
    w.ghLeagues = [...document.querySelectorAll('.gh-ed-league:checked')].map((x) => x.value);
    if (!w.ghLeagues.length) delete w.ghLeagues;
    commit();
  }));
  const teamBox = $('gh-ed-teams');
  if (teamBox) teamBox.addEventListener('change', () => {
    const all = [...teamBox.querySelectorAll('.gh-ed-tm')], on = all.filter((c) => c.checked).map((c) => c.value);
    delete w.ghTeam;
    if (!on.length || on.length === all.length) delete w.ghTeams; else w.ghTeams = on;      // none or all ticked = every team I follow
    commit();
  });
  $('gh-ed-count').addEventListener('input', (e) => { w.ghCount = parseInt(e.target.value, 10); $('gh-ed-count-val').textContent = w.ghCount; commit(); });
  $('gh-ed-board').addEventListener('change', (e) => set('ghPickBoard', e.target.value, 'week'));
  bool('gh-ed-onlyf', 'ghOnlyFollowed', true); bool('gh-ed-record', 'ghRecord', true); bool('gh-ed-rank', 'ghRank', true); bool('gh-ed-venue', 'ghVenue', true); bool('gh-ed-tv', 'ghTv', true);
  bool('gh-ed-odds', 'ghOdds', false); bool('gh-ed-last', 'ghLastPlay', true); bool('gh-ed-winp', 'ghWinProb', true); bool('gh-ed-ghost', 'ghGhost', true); bool('gh-ed-colors', 'ghColors', true); bool('gh-ed-upd', 'ghUpdated', true); bool('gh-ed-fit', 'ghFit', true); bool('gh-ed-tapcycle', 'ghTapCycle', true);
  $('gh-ed-alert').addEventListener('change', (e) => { set('ghAlert', e.target.value, 'off'); syncAlert(); });
  syncAlert();
  $('gh-ed-alert-sec').addEventListener('change', (e) => set('ghAlertSec', Number(e.target.value), 8));
  $('gh-ed-alert-delay').addEventListener('change', (e) => set('ghAlertDelay', Number(e.target.value), 0));
  bool('gh-ed-alert-sound', 'ghAlertSound', false);
  $('gh-ed-refresh').addEventListener('change', (e) => { if (e.target.value) w.ghRefreshSec = Number(e.target.value); else delete w.ghRefreshSec; commit(); });
  $('gh-ed-font').addEventListener('input', (e) => { w.ghFontPx = parseInt(e.target.value, 10); $('gh-ed-font-val').textContent = w.ghFontPx + 'px'; commit(); });
}
