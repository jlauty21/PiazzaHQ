// Family pick'em screen, shared by the Family Hub page on a phone (hub.html) and the Family Hub tab of the control app (app.html): pick who you are, tap the team you
// think wins each game, see everyone's picks under the teams and the standings. The host page gives it a container and its own way of talking to the server:
//   const ui = PickemUI.mount(container, { api(path, init) -> Promise<json>, toast(text) });
//   ui.refresh()   redraw from the server (the hosts call it when a live "scores" update arrives)
// The rules and the data are src/scores.js (/api/scores/pickem, /api/scores/pickem/pick). Covered by test/ui/pickem-ui.spec.js.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bad = (r) => !r || r.error || r.__networkError || r.__authFailed || r.__parseError;
  const WHO_KEY = 'gh_pick_profile';          // the same key the Settings card used, so a person already chosen stays chosen
  const CSS = `
  .pk { color: var(--text, #eef2fb); font-family: inherit; padding: 12px 12px 28px; max-width: 760px; margin: 0 auto; }
  .pk * { box-sizing: border-box; }
  .pk button { font: inherit; cursor: pointer; }
  .pk-head { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted, #9aa6bd); margin: 4px 0 8px; }
  .pk-who { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
  .pk-person { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px 6px 6px; border-radius: 999px; border: 1px solid var(--border, rgba(255,255,255,.14)); background: var(--card, #1b2133); color: var(--text, #eef2fb); font-size: 14px; font-weight: 600; }
  .pk-person.on { background: var(--accent, #4A90D9); border-color: var(--accent, #4A90D9); color: #fff; }
  .pk-person.on .pk-dot { box-shadow: 0 0 0 2px #fff; }
  .pk-dot { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 50%; font-size: 12px; font-weight: 800; color: #fff; flex: none; }
  .pk-games { display: flex; flex-direction: column; gap: 12px; margin-bottom: 18px; }
  .pk-game { background: var(--card, #1b2133); border: 1px solid var(--border, rgba(255,255,255,.14)); border-radius: 14px; padding: 10px 10px 8px; }
  .pk-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--muted, #9aa6bd); margin-bottom: 8px; }
  .pk-meta .live { color: #e0584c; font-weight: 700; }
  .pk-sides { display: flex; gap: 8px; }
  .pk-side { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .pk-team { width: 100%; min-height: 58px; padding: 8px 6px; border-radius: 12px; border: 2px solid var(--border, rgba(255,255,255,.14)); background: var(--card2, rgba(255,255,255,.06)); color: var(--text, #eef2fb);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; font-weight: 700; font-size: 15px; line-height: 1.15; }
  .pk-team small { font-size: 12px; font-weight: 500; color: var(--muted, #9aa6bd); }
  .pk-team .sc { font-size: 22px; font-weight: 800; }
  .pk-team.pick { background: var(--accent, #4A90D9); border-color: var(--accent, #4A90D9); color: #fff; }
  .pk-team.pick small { color: rgba(255,255,255,.85); }
  .pk-team.won { border-color: #2f9e5b; }
  .pk-team.right { box-shadow: 0 0 0 2px #2f9e5b inset; }
  .pk-team.wrong { box-shadow: 0 0 0 2px #cf4a4f inset; }
  .pk-team:disabled { cursor: default; }
  .pk-team:disabled:not(.pick) { opacity: .75; }
  .pk-seen { display: flex; gap: 4px; flex-wrap: wrap; justify-content: center; min-height: 26px; }
  .pk-seen .pk-dot { width: 22px; height: 22px; font-size: 11px; }
  .pk-boards { display: flex; gap: 22px; flex-wrap: wrap; }
  .pk-board { flex: 1 1 200px; min-width: 0; }
  .pk-row { display: flex; align-items: center; gap: 10px; padding: 5px 0; font-size: 15px; border-bottom: 1px solid var(--border, rgba(255,255,255,.08)); }
  .pk-row:last-child { border-bottom: 0; }
  .pk-row .pos { width: 18px; color: var(--muted, #9aa6bd); }
  .pk-row .nm { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pk-row .rec { color: var(--muted, #9aa6bd); font-size: 13px; }
  .pk-empty { color: var(--muted, #9aa6bd); font-size: 14px; padding: 6px 0 14px; }
  .pk-got { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 11px; color: var(--muted, #9aa6bd); min-height: 26px; }
  .pk-got .pk-dot { width: 20px; height: 20px; font-size: 10px; opacity: .85; }
  .pk-tb { border: 1px solid var(--border, rgba(255,255,255,.14)); background: var(--card, #1b2133); border-radius: 14px; padding: 12px 14px; margin-bottom: 18px; }
  .pk-tbq { font-size: 13px; color: var(--muted, #9aa6bd); }
  .pk-tbgame { font-weight: 700; font-size: 15px; margin: 4px 0 10px; }
  .pk-tbrow { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pk-tbrow input { width: 96px; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--border, rgba(255,255,255,.2)); background: var(--bg, #0f1422); color: inherit; font-size: 16px; font-family: inherit; }
  .pk-tbrow button { padding: 9px 16px; border-radius: 10px; border: 0; background: var(--accent, #4a90d9); color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; font-family: inherit; }
  .pk-tbguess { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 4px; font-size: 14px; }
  .pk-wins { margin-top: 18px; }
  .pk-wk { color: var(--muted, #9aa6bd); font-size: 13px; width: 56px; flex: none; }
  .pk-trophy { font-size: 14px; }
  `;
  let styled = false;
  function addStyle() { if (styled || typeof document === 'undefined') return; styled = true; const el = document.createElement('style'); el.textContent = CSS; document.head.appendChild(el); }

  function mount(root, host) {
    addStyle();
    const api = host.api, toast = host.toast || (() => {});
    let data = null, who = null, busy = false, fetchedAs = 0;
    const store = { get() { try { return Number(localStorage.getItem(WHO_KEY)) || null; } catch (e) { return null; } }, set(v) { try { localStorage.setItem(WHO_KEY, String(v)); } catch (e) { /* private window */ } } };
    const dot = (p) => `<span class="pk-dot" style="background:${esc(p.color || '#7a8699')}" data-name="${esc(p.name || '')}">${esc((p.name || '?').slice(0, 1).toUpperCase())}</span>`;
    const when = (g) => { const ms = Date.parse(g.start); return Number.isFinite(ms) ? new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };

    function teamBtn(g, t, profiles) {
      const mine = g.picks && g.picks[who] === t.id;   // until a game locks the server sends only the viewer's own pick
      const over = g.state === 'post';
      const decided = over && (g.home.winner || g.away.winner);
      const result = mine && decided ? (t.winner ? ' right' : ' wrong') : '';
      const sc = g.state !== 'pre' && t.score != null ? `<span class="sc">${esc(t.score)}</span>` : '';
      const seen = profiles.filter((p) => g.picks && g.picks[p.id] === t.id);
      return `<div class="pk-side"><button type="button" class="pk-team${mine ? ' pick' : ''}${over && t.winner ? ' won' : ''}${result}" data-g="${esc(g.id)}" data-t="${esc(t.id)}" ${g.locked ? 'disabled' : ''}>
        <span>${esc(t.short || t.name)}</span>${t.record ? `<small>${esc(t.record)}</small>` : ''}${sc}</button><div class="pk-seen">${seen.map(dot).join('')}</div></div>`;
    }
    // before the game starts the picks are hidden from everyone else: only who has picked shows
    const gotRow = (g, profiles) => { const who2 = profiles.filter((p) => (g.picked || []).includes(p.id)); return g.locked ? '' : `<div class="pk-got"><span>Picked</span>${who2.length ? who2.map(dot).join('') : '<span>–</span>'}</div>`; };
    function gameCard(g, profiles) {
      const left = g.homeFirst ? g.home : g.away, right = g.homeFirst ? g.away : g.home;
      const status = g.state === 'in' ? `<span class="live">${esc(g.detail || 'In progress')}</span>` : g.state === 'post' ? '<span>Final</span>' : `<span>${esc(when(g))}${g.locked ? ' · locked' : ''}</span>`;
      return `<div class="pk-game"><div class="pk-meta"><span>${esc(g.leagueName)}</span>${status}</div><div class="pk-sides">${teamBtn(g, left, profiles)}${teamBtn(g, right, profiles)}</div>${gotRow(g, profiles)}</div>`;
    }
    const board = (rows) => (rows && rows.length) ? rows.slice(0, 10).map((b, i) => `<div class="pk-row"><span class="pos">${i + 1}</span>${dot({ name: b.name, color: b.color })}<span class="nm">${esc(b.name)}</span><b>${b.correct}</b><span class="rec">–${b.wrong}</span>${b.weeksWon ? `<span class="pk-trophy" title="Weeks won">${phqIco('trophy')}${b.weeksWon}</span>` : ''}</div>`).join('') : '<div class="pk-empty">No picks yet.</div>';

    const matchup = (g) => { const l = g.homeFirst ? g.home : g.away, r = g.homeFirst ? g.away : g.home; return esc(l.short || l.name) + (g.homeFirst ? ' v ' : ' at ') + esc(r.short || r.name); };
    function tiebreakBlock(games, profiles) {
      const tb = data.tiebreak, g = tb && games.find((x) => x.id === tb.game_id);
      if (!g) return '';
      const nameOf = (id) => (profiles.find((p) => p.id === Number(id)) || {}).name || '';
      if (!tb.locked) {
        const mine = tb.guesses && tb.guesses[who];
        return `<div class="pk-head">Tiebreaker</div><div class="pk-tb"><div class="pk-tbq">Guess the total points of the last game of the week</div><div class="pk-tbgame">${matchup(g)} · ${esc(when(g))}</div>
          <div class="pk-tbrow"><input type="number" inputmode="numeric" min="0" max="500" id="pk-tb-in" value="${mine == null ? '' : esc(mine)}" aria-label="Total points"><button type="button" id="pk-tb-save">Save</button></div>
          <div class="pk-got"><span>Guessed</span>${profiles.filter((p) => (tb.guessed || []).includes(p.id)).map(dot).join('') || '<span>–</span>'}</div></div>`;
      }
      const ids = Object.keys(tb.guesses || {});
      const total = g.state === 'post' && g.home.score != null && g.away.score != null ? Number(g.home.score) + Number(g.away.score) : null;
      return `<div class="pk-head">Tiebreaker</div><div class="pk-tb"><div class="pk-tbgame">${matchup(g)}</div>
        ${ids.length ? `<div class="pk-tbguess">${ids.map((id) => `<span>${esc(nameOf(id))} <b>${esc(tb.guesses[id])}</b></span>`).join('')}</div>` : '<div class="pk-tbq">No guesses</div>'}
        ${total != null ? `<div class="pk-tbq" style="margin-top:8px">Final total <b>${total}</b></div>` : ''}</div>`;
    }
    function weeksBlock(profiles) {
      const weeks = data.weeks || [];
      if (!weeks.length) return '';
      const nm = (id) => (profiles.find((p) => p.id === id) || {}).name || '';
      return `<div class="pk-wins"><div class="pk-head">Past weeks</div>${weeks.map((w) => `<div class="pk-row"><span class="pk-wk">${esc(new Date(w.start).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</span><span class="pk-trophy">${phqIco('trophy')}</span><span class="nm">${w.winners.map((id) => esc(nm(id))).join(' · ')}</span><b>${w.correct}</b>${w.byTiebreak ? '<span class="rec">Tiebreaker</span>' : w.shared ? '<span class="rec">Shared</span>' : ''}</div>`).join('')}</div>`;
    }

    function draw() {
      if (!data || data.ok === false) { root.innerHTML = '<div class="pk"><div class="pk-empty">Could not load the games right now.</div></div>'; return; }
      const profiles = data.profiles || [];
      if (!profiles.length) { root.innerHTML = '<div class="pk"><div class="pk-empty">Add family profiles first (Settings › Family profiles). Each person picks as themselves.</div></div>'; return; }
      if (!profiles.some((p) => p.id === who)) who = profiles.some((p) => p.id === store.get()) ? store.get() : profiles[0].id;
      const games = data.games || [];
      root.innerHTML = `<div class="pk">
        <div class="pk-head">I am</div>
        <div class="pk-who">${profiles.map((p) => `<button type="button" class="pk-person${p.id === who ? ' on' : ''}" data-who="${p.id}">${dot(p)}<span>${esc(p.name)}</span></button>`).join('')}</div>
        <div class="pk-games">${games.length ? games.map((g) => gameCard(g, profiles)).join('') : '<div class="pk-empty">No games to pick right now. Games show up a few days before they start.</div>'}</div>
        ${tiebreakBlock(games, profiles)}
        <div class="pk-boards"><div class="pk-board"><div class="pk-head">This week</div>${board(data.week)}</div><div class="pk-board"><div class="pk-head">Season</div>${board(data.season)}</div></div>
        ${weeksBlock(profiles)}
      </div>`;
      root.querySelectorAll('[data-who]').forEach((b) => b.addEventListener('click', () => { who = Number(b.dataset.who); store.set(who); refresh(); }));
      const tbSave = root.querySelector('#pk-tb-save');
      if (tbSave) tbSave.addEventListener('click', async () => {
        const v = root.querySelector('#pk-tb-in').value.trim(), gid = data.tiebreak.game_id;
        const r = await api('/api/scores/pickem/tiebreak', { method: v === '' ? 'DELETE' : 'POST', body: JSON.stringify({ profile_id: who, game_id: gid, guess: v === '' ? undefined : Number(v) }) }).catch(() => null);
        if (r && r.error) { toast(r.error); return; }
        toast('Saved');
        refresh();
      });
      root.querySelectorAll('.pk-team[data-g]').forEach((b) => b.addEventListener('click', async () => {
        if (busy) return;
        const g = games.find((x) => x.id === b.dataset.g);
        const same = g && g.picks && g.picks[who] === b.dataset.t;
        busy = true;
        const r = await api('/api/scores/pickem/pick', { method: same ? 'DELETE' : 'POST', body: JSON.stringify({ profile_id: who, game_id: b.dataset.g, team_id: b.dataset.t }) }).catch(() => null);
        busy = false;
        if (r && r.error) { toast(r.error); return; }
        refresh();
      }));
    }
    // the server hides everyone else's picks until a game locks, so ask as the person who is looking (and once more if that turns out to be someone else than first guessed)
    async function refresh(again) {
      const as = who || store.get() || 0;
      fetchedAs = as;
      const r = await api('/api/scores/pickem' + (as ? '?as=' + as : '')).catch(() => null);
      data = bad(r) ? { ok: false } : r;
      const profiles = (data && data.profiles) || [];
      if (profiles.length && !profiles.some((p) => p.id === who)) who = profiles.some((p) => p.id === store.get()) ? store.get() : profiles[0].id;
      if (!again && who && who !== fetchedAs && data.ok !== false) return refresh(true);
      draw();
    }
    root.innerHTML = '<div class="pk"><div class="pk-empty">Loading…</div></div>';
    refresh();
    return { refresh };
  }
  window.PickemUI = { mount };
})();
