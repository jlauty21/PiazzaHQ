// Game Hub, control-app side: (1) the Game Hub card in Settings (teams everyone follows, team logos, calendar feed, family pick'em), (2) the options panel of a Game Hub widget.
// The wall widget itself is js/display/18-gamehub-widget.js; the data and rules are src/scores.js. Everything here talks to /api/scores/*.
const ghAttr = (s) => escapeHtml(s);

// ───────────────────────── the Settings card ─────────────────────────
function ghSettingsMarkup() {
  return `
    <p style="font-size:13px;color:var(--muted);margin:0 0 12px">Live scores, schedules and a family pick'em for the teams you follow. Pick the teams once here; every screen uses the same list. Add a Game Hub widget from Layout to put it on a wall.</p>
    <div class="settings-row" style="display:flex;justify-content:space-between;align-items:center">
      <label style="margin-bottom:0">Game Hub on</label>
      <input type="checkbox" id="gh-enabled" checked style="width:20px;height:20px;accent-color:var(--accent)">
    </div>
    <div class="settings-row"><label>Refresh while a game is on ${infoBtn("How often the scores are asked for again while a team you follow is playing. The score service itself only changes every 10 to 30 seconds, so faster than 10 is no use. A slower choice is easier on a small Raspberry Pi. Each widget can also pick its own pace.")}</label>
      <select class="form-input" id="gh-live">${[[10, 'Every 10 seconds'], [15, 'Every 15 seconds'], [20, 'Every 20 seconds'], [30, 'Every 30 seconds'], [60, 'Every minute']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
    <div id="gh-how" style="font-size:12px;color:var(--muted);background:var(--card);border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin:0 0 12px">
      <div style="font-weight:600;color:var(--text);margin-bottom:4px">How Game Hub behaves during a game</div>
      <div>Three separate things can happen, each set where you use it:</div>
      <ul style="margin:4px 0 0;padding-left:18px">
        <li><b>The widget appears.</b> On the widget: Show it, only on game days, only around game time, or always.</li>
        <li><b>A rotation stays on it.</b> On a widget in a rotation: Stay on this while a game is on.</li>
        <li><b>A whole screen switches.</b> Below, under Game day.</li>
      </ul>
    </div>
    <div class="settings-row"><label>Your teams ${infoBtn("Every team you follow, with its own calendar. Add to calendar puts all of that team's games on your calendars, and Remove takes them off again. You can show, hide or recolor each calendar in the Calendars tab.")}</label>
      <div id="gh-followed" style="display:flex;flex-direction:column;gap:8px"></div>
      <div id="gh-cal" style="display:flex;flex-direction:column;gap:8px;margin-top:8px"></div></div>
    <div class="settings-row">
      <label>Add a team</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <select class="form-input" id="gh-league" style="flex:1 1 150px">${GH_LEAGUE_GROUPS.map(([g, list]) => `<optgroup label="${ghAttr(g)}">${list.map(([k, n]) => `<option value="${k}">${ghAttr(n)}</option>`).join('')}</optgroup>`).join('')}</select>
        <input class="form-input" id="gh-search" placeholder="Search teams, e.g. Broncos" style="flex:2 1 180px" maxlength="40">
      </div>
      <div id="gh-results" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>
      <p style="font-size:11.5px;color:var(--muted);margin:8px 0 0">By following a team you agree that the logos of its league's teams (for college teams, of its opponents) are downloaded from ESPN to your devices. Logos belong to their teams and leagues. You can turn this off under Team logos.</p>
    </div>
    <div class="settings-row">
      <label>Team logos ${infoBtn("Logos belong to their teams and leagues, so Piazza HQ does not include any. Once you follow a team, every device downloads the logos of the teams in the leagues of your teams (for college teams, their opponents) directly from ESPN by itself and keeps them. Remove them deletes this device's logos and stops the downloading everywhere; Download turns it back on. Without logos, each team shows in its colors with its abbreviation.")}</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn" id="gh-logos-btn" style="background:var(--bg);color:var(--text);border:1px solid var(--border);width:auto;margin-top:0;padding:8px 14px;font-size:13px">Download team logos</button>
        <button type="button" class="btn" id="gh-logos-rm" style="background:var(--bg);color:var(--text);border:1px solid var(--border);width:auto;margin-top:0;padding:8px 14px;font-size:13px;display:none">Remove them</button>
        <span id="gh-logos-status" style="font-size:12px;color:var(--muted)"></span>
      </div>
    </div>
    <div class="settings-row">
      <label>Game day ${infoBtn("Pick a display for a screen and it switches to it by itself while a team you follow plays: from a while before the game starts, through the game, until a little after the final. Then it goes back. Nothing is saved over the screen's own display, and it waits while someone is touching the screen.")}</label>
      <div id="gh-gameday"><span style="font-size:12px;color:var(--muted)">Loading…</span></div>
    </div>
    <div class="settings-row">
      <label>Family pick'em</label>
      <p style="font-size:12px;color:var(--muted);margin:0">The family pick'em is in Family Hub, on the Pick'em tab. It shows up there once you follow a team.</p>
    </div>
    <div class="settings-row">
      <label>Pick'em games ${infoBtn("The pick'em offers every game in the leagues of the teams you follow, from the last few days to the next week. Untick a league to leave it out, or turn on Only games with a team I follow to keep the list short.")}</label>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:0 0 8px"><input type="checkbox" id="gh-pick-mine" style="width:18px;height:18px;accent-color:var(--accent)"> Only games with a team I follow</label>
      <div id="gh-pick-lgs" style="display:flex;flex-wrap:wrap;gap:6px 14px"></div>
    </div>
    <p style="font-size:11px;color:var(--muted);margin-top:10px">${ghAttr(GH_DISCLAIMER)}</p>`;
}

let _ghFollowed = [], _ghPick = { pick: { leagues: [], onlyMine: false }, choices: [] };
// the Pick'em games row: which of the followed teams' leagues feed the pick'em (all ticked = no limit), and whether only games with a followed team count
function ghDrawPick() {
  const box = $('gh-pick-lgs');
  if (!box) return;
  const { pick, choices } = _ghPick, on = (k) => !pick.leagues.length || pick.leagues.includes(k);
  $('gh-pick-mine').checked = !!pick.onlyMine;
  box.innerHTML = choices.length ? choices.map((c) => `<label style="display:flex;align-items:center;gap:6px;font-size:13px;margin:0"><input type="checkbox" class="gh-pick-lg" value="${ghAttr(c.key)}" ${on(c.key) ? 'checked' : ''}> ${ghAttr(c.name)}</label>`).join('') : '<span style="font-size:12px;color:var(--muted)">Follow a team to choose leagues.</span>';
}
async function ghSavePick() {
  const all = [...document.querySelectorAll('.gh-pick-lg')], on = all.filter((c) => c.checked).map((c) => c.value);
  const leagues = on.length === all.length || !on.length ? [] : on;
  if (await ghSave({ pickLeagues: leagues, pickOnlyMine: $('gh-pick-mine').checked })) showToast('Saved');
  ghDrawPick();
}
const ghSave = async (body) => {
  const r = await apiFetch('/api/scores/followed', { method: 'PUT', body: JSON.stringify(body) });
  if (r && r.error) { showToast(r.error); return false; }
  if (r && r.followed) _ghFollowed = r.followed;
  if (r && r.pick) _ghPick = { pick: r.pick, choices: r.pickChoices || [] };
  if (r && r.followed) window._pickemEnabled = r.enabled !== false && r.followed.length > 0;   // the Pick'em tab in Family Hub appears with the first followed team
  return true;
};
function ghDrawFollowed() {
  ghDrawPick();
  const box = $('gh-followed');
  if (!box) return;
  if (!_ghFollowed.length) { box.innerHTML = '<span style="font-size:12px;color:var(--muted)">No teams yet. Search below to add one.</span>'; ghCalDraw(); return; }
  // one row per team: its color, its name, its calendar (the slot is filled in by ghCalDraw), and the ✕ that stops following it
  box.innerHTML = _ghFollowed.map((t, i) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--card);border:1px solid var(--border);border-radius:10px;padding:6px 8px 6px 12px;font-size:13px">
      <span style="flex:1 1 70px;min-width:0;display:flex;align-items:center;gap:8px"><span style="flex:none;width:10px;height:10px;border-radius:50%;background:${ghAttr(t.color || '#7a8699')}"></span>${ghAttr(t.short || t.name)} <small style="color:var(--muted)">${ghAttr((GH_LEAGUES.find((l) => l[0] === t.league) || [])[1] || '')}</small></span>
      <span class="gh-cal-slot" data-team="${ghAttr(t.league + ':' + t.id)}" style="flex:none;display:inline-flex;align-items:center;gap:8px"></span>
      <button type="button" data-rm="${i}" aria-label="Stop following ${ghAttr(t.name)}" style="background:none;border:none;color:var(--muted);font-size:15px;cursor:pointer;padding:0 2px;flex:none;width:auto;margin:0">✕</button></div>`).join('');
  box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', async () => {
    const next = _ghFollowed.filter((_, i) => i !== Number(b.dataset.rm));
    if (await ghSave({ followed: next })) ghDrawFollowed();
  }));
  ghCalDraw();
}
async function ghSearchTeams() {
  const res = $('gh-results'), q = $('gh-search').value.trim(), league = $('gh-league').value;
  if (!q) { res.innerHTML = ''; return; }
  res.innerHTML = '<span style="font-size:12px;color:var(--muted)">Searching…</span>';
  const r = await apiFetch('/api/scores/teams?league=' + encodeURIComponent(league) + '&q=' + encodeURIComponent(q));
  if (!r || r.error || !Array.isArray(r.teams)) { res.innerHTML = '<span style="font-size:12px;color:var(--muted)">Could not reach the score service. Try again in a minute.</span>'; return; }
  if (!r.teams.length) { res.innerHTML = '<span style="font-size:12px;color:var(--muted)">No team matches that.</span>'; return; }
  res.innerHTML = r.teams.slice(0, 12).map((t, i) => `<button type="button" data-add="${i}" style="display:inline-flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--border);border-radius:10px;padding:7px 12px;font-size:13px;cursor:pointer;color:var(--text)">
      <span style="width:10px;height:10px;border-radius:50%;background:${ghAttr(t.color || '#7a8699')}"></span>${ghAttr(t.name)}</button>`).join('');
  res.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', async () => {
    const t = r.teams[Number(b.dataset.add)];
    if (_ghFollowed.some((f) => f.league === league && f.id === t.id)) { showToast('Already following ' + t.name); return; }
    if (await ghSave({ followed: [..._ghFollowed, { league, id: t.id, name: t.name, short: t.short, abbr: t.abbr, color: t.color, alt: t.alt }] })) {
      ghDrawFollowed(); $('gh-search').value = ''; res.innerHTML = ''; showToast('Following ' + t.name + ' (the logos for its league download by themselves)');
      ghKickLogos();
    }
  }));
}
async function ghLogosStatus() {
  const r = await apiFetch('/api/scores/logos/status');
  const n = r && r.count ? r.count : 0;
  const off = !!(r && r.auto === false);   // Remove turned the automatic download off for the household; Download turns it back on
  for (const pre of ['gh-logos', 'gh-w-logos']) {
    if ($(pre + '-status')) $(pre + '-status').textContent = (n ? n + ' logos on this device' : 'No logos on this device') + (off ? '. Automatic download is off, tap Download to turn it on.' : '');
    if ($(pre + '-rm')) $(pre + '-rm').style.display = n ? '' : 'none';
  }
}
// the Download / Remove buttons, in the Settings card (prefix gh-logos) and in a widget's options panel (prefix gh-w-logos)
async function ghLogosDownload(pre) {
  const have = await apiFetch('/api/scores/followed');
  if (!have || !Array.isArray(have.followed) || !have.followed.length) { showToast('Follow a team first'); return; }
  const b = $(pre + '-btn'); b.disabled = true; $(pre + '-status').textContent = 'Downloading from ESPN…';
  const r = await apiFetch('/api/scores/logos/download', { method: 'POST', body: '{}' });
  b.disabled = false;
  if (r && r.error) { $(pre + '-status').textContent = r.error; return; }
  await ghLogosStatus();
  showToast(r.failed ? `Downloaded ${r.downloaded}, ${r.failed} could not be fetched` : `Downloaded ${r.downloaded} logos`);
}
// A device looks for missing logos whenever somebody asks it for the scores (src/scores.js), and a screen with no Game Hub widget never does. So right after a team is followed this asks once
// (which starts the download) and then refreshes the logo count a few times, so the card shows them arriving.
function ghKickLogos() {
  apiFetch('/api/scores/hub').catch(() => {});
  for (const ms of [8000, 20000, 45000]) setTimeout(() => { try { ghLogosStatus(); } catch (e) { /* the card is closed */ } }, ms);
}
async function ghLogosRemove() { await apiFetch('/api/scores/logos', { method: 'DELETE' }); ghLogosStatus(); showToast('Logos removed from this device'); }

async function ghGamedayDraw() {
  const box = $('gh-gameday');
  if (!box) return;
  const [cfg, screens, displays] = await Promise.all([apiFetch('/api/scores/gameday'), apiFetch('/api/screens'), apiFetch('/api/displays')]);
  const list = Array.isArray(screens) ? screens : [];
  const disp = Array.isArray(displays) ? displays : [];
  if (!cfg || cfg.error || !list.length) { box.innerHTML = '<span style="font-size:12px;color:var(--muted)">No screens to set up yet.</span>'; return; }
  // only the screens that switch on game day are listed; the rest are added from the picker below, so a long list of screens never fills the card
  const map = {};
  for (const sc of list) if (cfg.screens && cfg.screens[sc.device_id]) map[sc.device_id] = cfg.screens[sc.device_id];
  let lead = cfg.leadMin, linger = cfg.lingerMin, timing = false;
  // the picker offers only screens that are online right now; the ones already set stay listed (so they can be removed) whether or not they are online
  const dupes = new Set(list.filter((s) => s.online || map[s.device_id]).map((s) => s.name || s.device_id).filter((n, i, a) => a.indexOf(n) !== i));
  const nameOf = (sc) => (sc.name || sc.device_id) + (dupes.has(sc.name || sc.device_id) ? ' (' + String(sc.device_id).slice(-4) + ')' : '');
  const dispName = (slug) => (disp.find((d) => d.slug === slug) || {}).name || slug;
  const save = async () => {
    const r = await apiFetch('/api/scores/gameday', { method: 'PUT', body: JSON.stringify({ screens: map, leadMin: lead, lingerMin: linger }) });
    if (r && r.error) showToast(r.error); else showToast('Game day saved');
  };
  const draw = () => {
    const set = list.filter((sc) => map[sc.device_id]), free = list.filter((sc) => !map[sc.device_id] && sc.online);
    const offline = list.filter((sc) => !map[sc.device_id] && !sc.online).length;
    const btn = 'background:var(--bg);color:var(--text);border:1px solid var(--border);width:auto;margin-top:0;padding:6px 12px;font-size:13px';
    box.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px">${set.length ? set.map((sc) => `
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1 1 200px;font-size:13px">${ghAttr(nameOf(sc))} <span style="color:var(--muted)">→</span> ${ghAttr(dispName(map[sc.device_id]))}</span>
        <button type="button" class="btn gh-gd-rm" data-dev="${ghAttr(sc.device_id)}" aria-label="Stop switching ${ghAttr(nameOf(sc))} on game day" style="${btn}">Remove</button></div>`).join('') : '<span style="font-size:12px;color:var(--muted)">No screens switch on game day yet.</span>'}</div>
      ${free.length && disp.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <select class="form-input" id="gh-gd-screen" style="flex:1 1 150px">${free.map((sc) => `<option value="${ghAttr(sc.device_id)}">${ghAttr(nameOf(sc))}${sc.assigned_display_name ? ' (now ' + ghAttr(sc.assigned_display_name) + ')' : ''}</option>`).join('')}</select>
        <select class="form-input" id="gh-gd-disp" style="flex:1 1 150px">${disp.map((d) => `<option value="${ghAttr(d.slug)}">${ghAttr(d.name)}</option>`).join('')}</select>
        <button type="button" class="btn" id="gh-gd-add" style="${btn}">Add a screen</button></div>` : (offline ? '<div style="font-size:12px;color:var(--muted);margin-top:10px">Only screens that are online can be added, and no other screen is online right now.</div>' : '')}
      <div style="font-size:12px;color:var(--muted);margin-top:10px">Switches ${lead} min before the game starts and goes back ${linger} min after the final. <button type="button" id="gh-gd-timing" style="background:none;border:none;color:var(--accent);font-size:12px;cursor:pointer;padding:0">${timing ? 'Done' : 'Change'}</button></div>
      <div style="display:${timing ? 'flex' : 'none'};gap:12px;flex-wrap:wrap;margin-top:8px">
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;margin:0">Switch this many minutes before the game starts <input class="form-input" id="gh-gd-lead" type="number" min="0" max="1440" step="15" value="${lead}" style="width:80px"></label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;margin:0">Go back this many minutes after the final <input class="form-input" id="gh-gd-linger" type="number" min="0" max="1440" step="5" value="${linger}" style="width:80px"></label>
      </div>`;
    box.querySelectorAll('.gh-gd-rm').forEach((b) => b.addEventListener('click', async () => {
      const sc = list.find((x) => x.device_id === b.dataset.dev), name = sc ? nameOf(sc) : b.dataset.dev;
      if (!confirm(`Stop switching ${name} on game day?`)) return;
      delete map[b.dataset.dev]; draw(); await save();
    }));
    const add = $('gh-gd-add');
    if (add) add.addEventListener('click', async () => { map[$('gh-gd-screen').value] = $('gh-gd-disp').value; draw(); await save(); });
    $('gh-gd-timing').addEventListener('click', () => { timing = !timing; draw(); });
    const num = (id, max) => Math.max(0, Math.min(max, Math.round(Number($(id).value) || 0)));
    $('gh-gd-lead').addEventListener('change', async () => { lead = num('gh-gd-lead', 1440); await save(); draw(); });
    $('gh-gd-linger').addEventListener('change', async () => { linger = num('gh-gd-linger', 1440); await save(); draw(); });
  };
  draw();
}

function ghSettingsWire() {
  const card = $('s-gh-card');
  if (!card) return;
  card.innerHTML = ghSettingsMarkup();
  apiFetch('/api/scores/followed').then((r) => {
    _ghFollowed = (r && r.followed) || [];
    if ($('gh-enabled')) $('gh-enabled').checked = !r || r.enabled !== false;
    if ($('gh-live')) $('gh-live').value = String((r && r.liveSec) || 20);
    if (r && r.pick) _ghPick = { pick: r.pick, choices: r.pickChoices || [] };
    ghDrawPick();
    ghDrawFollowed();
  });
  $('gh-enabled').addEventListener('change', async (e) => { if (await ghSave({ enabled: e.target.checked })) showToast(e.target.checked ? 'Game Hub on' : 'Game Hub off'); });
  $('gh-pick-mine').addEventListener('change', ghSavePick);
  $('gh-pick-lgs').addEventListener('change', ghSavePick);
  $('gh-live').addEventListener('change', async (e) => { if (await ghSave({ liveSec: Number(e.target.value) })) showToast('Saved'); });
  let timer = null;
  $('gh-search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(ghSearchTeams, 350); });
  $('gh-league').addEventListener('change', ghSearchTeams);
  ghLogosStatus();
  ghGamedayDraw();
  $('gh-logos-btn').addEventListener('click', () => ghLogosDownload('gh-logos'));
  $('gh-logos-rm').addEventListener('click', ghLogosRemove);
}

// Games on your calendar: each followed team's row in "Your teams" gets an Add to calendar / Remove button (the .gh-cal-slot in ghDrawFollowed); feeds whose team is no longer
// followed, and the old combined "Game Hub" feed, are listed under the teams so they can still be removed
const GH_CAL_FEED = /\/api\/scores\/calendar\.ics(?:\?team=([^&#]+))?$/;
const ghCalBtn = 'background:var(--bg);color:var(--text);border:1px solid var(--border);width:auto;margin-top:0;padding:6px 12px;font-size:13px';
async function ghCalDraw() {
  const box = $('gh-cal');
  if (!box) return;
  const all = await apiFetch('/api/feeds');
  if (!Array.isArray(all)) { box.innerHTML = '<span style="font-size:12px;color:var(--muted)">Could not read your calendars. Try again in a minute.</span>'; return; }
  const feeds = all.map((f) => ({ f, m: GH_CAL_FEED.exec(String(f.url || '')) })).filter((x) => x.m).map((x) => ({ ...x.f, team: x.m[1] ? decodeURIComponent(x.m[1]) : '' }));
  const key = (t) => t.league + ':' + t.id;
  const rmBtn = (feed) => `<small style="color:var(--muted)">On your calendars</small><button type="button" class="btn gh-cal-rm" data-feed="${ghAttr(feed.id)}" data-name="${ghAttr(feed.name)}" style="${ghCalBtn}">Remove</button>`;
  document.querySelectorAll('#gh-followed .gh-cal-slot').forEach((slot) => {
    const feed = feeds.find((f) => f.team === slot.dataset.team);
    slot.innerHTML = feed ? rmBtn(feed) : `<button type="button" class="btn gh-cal-add" data-team="${ghAttr(slot.dataset.team)}" style="${ghCalBtn}">Add to calendar</button>`;
  });
  const orphan = (dot, label, sub, feed) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:0 8px 0 12px">
      <span style="flex:1 1 160px;font-size:13px;display:flex;align-items:center;gap:8px"><span style="width:10px;height:10px;border-radius:50%;background:${ghAttr(dot)}"></span>${ghAttr(label)} <small style="color:var(--muted)">${ghAttr(sub)}</small></span>${rmBtn(feed)}</div>`;
  const out = [];
  for (const f of feeds) if (f.team && !_ghFollowed.some((t) => key(t) === f.team)) out.push(orphan(f.color || '#7a8699', f.name, 'no longer followed', f));
  for (const f of feeds) if (!f.team) out.push(orphan(f.color || '#7a8699', f.name, 'all followed teams, combined', f));
  box.innerHTML = out.join('');
  const root = box.closest('.settings-row') || document;
  root.querySelectorAll('.gh-cal-add').forEach((b) => b.addEventListener('click', async () => {
    const t = _ghFollowed.find((x) => key(x) === b.dataset.team);
    if (!t) return;
    b.disabled = true;
    const u = await apiFetch('/api/scores/calendar-url?team=' + encodeURIComponent(key(t)));
    const r = u && u.url ? await apiFetch('/api/feeds', { method: 'POST', body: JSON.stringify({ name: (t.short || t.name) + ' games', url: u.url, color: t.color || '#e5484d' }) }) : { error: 'Could not reach the server.' };
    const nm = t.short || t.name;
    if (r && r.error) showToast(/already exists/i.test(r.error) ? `${nm} is already on your calendars` : r.error);
    else showToast(r.sync_warning ? `Added, but the first sync did not finish: ${r.sync_warning}` : `${nm} games added to your calendars`);
    ghCalDraw();
  }));
  root.querySelectorAll('.gh-cal-rm').forEach((b) => b.addEventListener('click', async () => {
    const name = String(b.dataset.name || '').replace(/ games$/, '');       // the feed is called "Hurricanes games"; the question reads "Take Hurricanes off ... Its games leave"
    if (!confirm(`Take ${name} off your calendars? Its games leave every calendar.`)) return;
    b.disabled = true;
    const r = await apiFetch('/api/feeds/' + encodeURIComponent(b.dataset.feed), { method: 'DELETE' });
    showToast(r && r.error ? r.error : `${name} removed from your calendars`);
    ghCalDraw();
  }));
}

// ───────────────────────── the widget's options ─────────────────────────
// the panel is folded into sections so it is short to scan; which ones are open is remembered while the app is open (What to show and When it appears start open)
const _ghSecOpen = { show: true, when: true };
// "Preview with a sample game": while on, the Live preview in the layout editor shows a made-up game (see buildPreviewUrl); the wall never does
let ghSamplePreview = false;
// one line that says what this widget does around a game, from its own settings: when it appears, what its rotation does, and where whole-screen switching lives
function ghHintHtml(w) {
  const vis = w.ghVisibility || 'today';
  const a = vis === 'always' ? 'This widget is always on the wall.' : vis === 'live' ? 'It appears from shortly before a game until a little after the final.' : 'It appears only on a day one of its teams plays.';
  const b = w.rotGroup ? (w.rotHold === true ? 'In its rotation it stays on while a game is on.' : 'In its rotation it takes its turn like any other widget.') : '';
  return `<span>${a}</span> ${b ? `<span>${b}</span> ` : ''}<span>Switching a whole screen is set in Settings › Game Hub › Game day.</span>`;
}
// the rotation card calls this after it changes, so the line above never lags behind
function ghHintRefresh(w) { const el = $('gh-hint'); if (el && w && w.type === 'gamehub') el.innerHTML = ghHintHtml(w); }
function drawWidgetSettingsPanel_Build_gamehub(_c) {
  const { w, _st } = _c;
  const sel = (id, opts, cur) => `<select class="form-input" id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${ghAttr(l)}</option>`).join('')}</select>`;
  const tog = (id, label, on) => `<div class="settings-row" style="display:flex;justify-content:space-between;align-items:center"><label style="margin-bottom:0">${label}</label><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)"></div>`;
  const onD = (v, d) => (v === undefined || v === null ? d : !!v);
  const fontPx = w.ghFontPx || 20, count = w.ghCount || 6;
  const leagues = Array.isArray(w.ghLeagues) ? w.ghLeagues : [];
  const sec = (key, title, inner) => `<details class="gh-sec" data-sec="${key}"${_ghSecOpen[key] ? ' open' : ''} style="border-top:1px solid var(--border);padding-top:8px;margin-top:8px"><summary style="font-weight:600;font-size:13px;cursor:pointer;margin-bottom:8px">${title}</summary>${inner}</details>`;
  _st.typeSpecificHtml = `
    <p id="gh-hint" style="font-size:12px;color:var(--muted);margin:0 0 10px">${ghHintHtml(w)}</p>
    <div class="settings-row" style="display:flex;justify-content:space-between;align-items:center"><label style="margin-bottom:0">Preview with a sample game ${infoBtn("Shows a made-up game on this widget in the Live preview, so you can judge its size, colors and details even when no team is playing. It is only in the preview here. The wall always shows the real scores.")}</label><input type="checkbox" id="gh-sample" ${ghSamplePreview ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)"></div>
    ${sec('show', 'What to show', `
    <div class="settings-row"><label>View</label>${sel('gh-view', GH_VIEWS, w.ghView || 'live')}</div>
    <div class="settings-row"><label>Teams ${infoBtn("Leave all unticked to use every team you follow. Tick some to limit this widget to them. With a rotation it can stay on this widget while one of them (or a game in a league ticked below) is playing.")}</label><div id="gh-teams" style="display:flex;flex-wrap:wrap;gap:6px 14px"><span style="font-size:12px;color:var(--muted)">Loading…</span></div></div>
    <div class="settings-row"><label>Also watch these leagues ${infoBtn("Any game in a ticked league also counts as a game on for this widget, and fills the scoreboard. Leave all unticked to use only your teams. To list every game in them, turn off Scoreboard: only my teams.")}</label>
      <div id="gh-lgs">${GH_LEAGUE_GROUPS.map(([g, list]) => `<details style="margin-bottom:6px"${list.some(([k]) => leagues.includes(k)) ? ' open' : ''}><summary style="font-size:13px;cursor:pointer">${ghAttr(g)}</summary><div style="display:flex;flex-wrap:wrap;gap:6px 14px;padding:6px 0 2px 14px">${list.map(([k, n]) => `<label style="display:flex;align-items:center;gap:6px;font-size:13px;margin:0"><input type="checkbox" class="gh-lg" value="${k}" ${leagues.includes(k) ? 'checked' : ''} style="accent-color:var(--accent)">${ghAttr(n)}</label>`).join('')}</div></details>`).join('')}</div></div>
    ${tog('gh-onlyf', 'Scoreboard: only my teams', onD(w.ghOnlyFollowed, true))}
    <div class="settings-row"><label>How many rows</label><div class="range-row"><input type="range" id="gh-count" min="1" max="12" step="1" value="${count}"><span class="range-val" id="gh-count-val">${count}</span></div></div>
    <div class="settings-row"><label>Pick'em standings</label>${sel('gh-board', [['week', 'This week'], ['season', 'Season']], w.ghPickBoard || 'week')}</div>`)}
    ${sec('when', 'When it appears', `
    <div class="settings-row"><label>Show it ${infoBtn("Only on game days keeps the wall clear until a followed team plays. It appears before the game starts, follows the game, and steps back after the final. Put it in a rotating group and it takes that spot only while there is a game.")}</label>
      ${sel('gh-vis', [['today', 'Only on a day a followed team plays'], ['live', 'Only around game time'], ['always', 'Always']], w.ghVisibility || 'today')}</div>
    <div class="settings-row" id="gh-timing"><label>Start showing (minutes before the game starts)</label><input class="form-input" id="gh-lead" type="number" min="0" max="1440" step="15" value="${w.ghLeadMin === undefined ? 120 : w.ghLeadMin}">
      <label style="margin-top:8px">Keep the final score up for (minutes)</label><input class="form-input" id="gh-linger" type="number" min="0" max="1440" step="5" value="${w.ghLingerMin === undefined ? 30 : w.ghLingerMin}"></div>`)}
    ${sec('details', 'Details on the card', `
    ${tog('gh-record', 'Team records', onD(w.ghRecord, true))}${tog('gh-rank', 'College rankings', onD(w.ghRank, true))}${tog('gh-venue', 'Stadium and city', onD(w.ghVenue, true))}${tog('gh-tv', 'TV channel', onD(w.ghTv, true))}
    ${tog('gh-odds', 'Betting line (off by default)', onD(w.ghOdds, false))}${tog('gh-last', 'Last play', onD(w.ghLastPlay, true))}${tog('gh-winp', 'Win probability bar', onD(w.ghWinProb, true))}
    ${tog('gh-ghost', 'Faded team logos behind the card', onD(w.ghGhost, true))}${tog('gh-colors', 'Team colors', onD(w.ghColors, true))}${tog('gh-upd', 'Show when it last updated', onD(w.ghUpdated, true))}${tog('gh-fit', 'Shrink the card to fit a small box', onD(w.ghFit, true))}${tog('gh-tapcycle', 'Tap the card to switch games', onD(w.ghTapCycle, true))}`)}
    ${sec('alerts', 'Score announcements', `
    <div class="settings-row"><label>Announce a score ${infoBtn("When a team you follow scores (a touchdown, a goal, a run) or its game ends, the widget can flash the score, drop a banner in the team\x27s color, or take over the whole screen for a moment. Basketball is left out because it scores every half minute. The scores come from ESPN a few seconds after the play, so use Wait for the TV if the screen would otherwise give a play away early.")}</label>${sel('gh-alert', [['off', 'Off'], ['flash', 'Flash the score'], ['banner', 'Banner'], ['full', 'Full screen']], w.ghAlert || 'off')}</div>
    <div id="gh-alert-more">
    <div class="settings-row"><label>It stays up for</label>${sel('gh-alert-sec', [[4, '4 seconds'], [8, '8 seconds'], [15, '15 seconds']], w.ghAlertSec || 8)}</div>
    <div class="settings-row"><label>Wait for the TV ${infoBtn("Holds everything on this widget back by this long, so the wall does not show a play before the TV broadcast does. A TV can run a minute or more behind.")}</label>${sel('gh-alert-delay', [[0, 'No wait'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes']], w.ghAlertDelay || 0)}</div>
    ${tog('gh-alert-sound', 'Short chime with the announcement', onD(w.ghAlertSound, false))}
    </div>`)}
    ${sec('look', 'Look and updates', `
    <div class="settings-row"><label>Check for new scores while a game is on</label>${sel('gh-refresh', [['', 'As set in Settings'], [10, 'Every 10 seconds'], [20, 'Every 20 seconds'], [30, 'Every 30 seconds'], [60, 'Every minute']], w.ghRefreshSec || '')}</div>
    <div class="settings-row"><label>Font Size (px)</label><div class="range-row"><input type="range" id="gh-font" min="8" max="64" step="1" value="${fontPx}"><span class="range-val" id="gh-font-val">${fontPx}px</span></div></div>
    <div class="settings-row"><label>Team logos</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn" id="gh-w-logos-btn" style="background:var(--bg);color:var(--text);border:1px solid var(--border);width:auto;margin-top:0;padding:8px 14px;font-size:13px">Download team logos</button>
        <button type="button" class="btn" id="gh-w-logos-rm" style="background:var(--bg);color:var(--text);border:1px solid var(--border);width:auto;margin-top:0;padding:8px 14px;font-size:13px;display:none">Remove them</button>
        <span id="gh-w-logos-status" style="font-size:12px;color:var(--muted)"></span>
      </div></div>`)}
    <p style="font-size:11px;color:var(--muted);margin-top:6px">Teams, team logos and the calendar are set once in Settings › Game Hub, for every screen.</p>
    <p style="font-size:11px;color:var(--muted);margin-top:6px">${ghAttr(GH_DISCLAIMER)}</p>`;
}
function drawWidgetSettingsPanel_Wire_gamehub(_c) {
  const { w } = _c;
  const set = (k, v, dflt) => { if (v === dflt) delete w[k]; else w[k] = v; };
  const bool = (id, k, dflt) => { const el = $(id); if (el) el.addEventListener('change', (e) => set(k, e.target.checked, dflt)); };
  const syncTiming = () => { const t = $('gh-timing'); if (t) t.style.display = ($('gh-vis').value === 'always') ? 'none' : ''; };
  $('gh-view').addEventListener('change', (e) => { w.ghView = e.target.value; });
  $('gh-vis').addEventListener('change', (e) => { w.ghVisibility = e.target.value; syncTiming(); ghHintRefresh(w); });
  syncTiming();
  document.querySelectorAll('details.gh-sec').forEach((d) => d.addEventListener('toggle', () => { _ghSecOpen[d.dataset.sec] = d.open; }));
  $('gh-sample').addEventListener('change', (e) => {
    ghSamplePreview = e.target.checked;
    if (typeof previewOn !== 'undefined' && previewOn) updateLivePreview();
    else if (ghSamplePreview) showToast('Turn on Live preview to see the sample game');
  });
  $('gh-lead').addEventListener('input', (e) => { const n = parseInt(e.target.value, 10); if (Number.isFinite(n)) w.ghLeadMin = Math.max(0, Math.min(1440, n)); });
  $('gh-linger').addEventListener('input', (e) => { const n = parseInt(e.target.value, 10); if (Number.isFinite(n)) w.ghLingerMin = Math.max(0, Math.min(1440, n)); });
  document.querySelectorAll('.gh-lg').forEach((c) => c.addEventListener('change', () => { w.ghLeagues = [...document.querySelectorAll('.gh-lg:checked')].map((x) => x.value); if (!w.ghLeagues.length) delete w.ghLeagues; }));
  $('gh-count').addEventListener('input', (e) => { w.ghCount = parseInt(e.target.value, 10); $('gh-count-val').textContent = w.ghCount; });
  $('gh-board').addEventListener('change', (e) => set('ghPickBoard', e.target.value, 'week'));
  bool('gh-onlyf', 'ghOnlyFollowed', true); bool('gh-record', 'ghRecord', true); bool('gh-rank', 'ghRank', true); bool('gh-venue', 'ghVenue', true); bool('gh-tv', 'ghTv', true);
  bool('gh-odds', 'ghOdds', false); bool('gh-last', 'ghLastPlay', true); bool('gh-winp', 'ghWinProb', true); bool('gh-ghost', 'ghGhost', true); bool('gh-colors', 'ghColors', true); bool('gh-upd', 'ghUpdated', true); bool('gh-fit', 'ghFit', true); bool('gh-tapcycle', 'ghTapCycle', true);
  const syncAlert = () => { const m = $('gh-alert-more'); if (m) m.style.display = ($('gh-alert').value === 'off') ? 'none' : ''; };
  $('gh-alert').addEventListener('change', (e) => { set('ghAlert', e.target.value, 'off'); syncAlert(); });
  syncAlert();
  $('gh-alert-sec').addEventListener('change', (e) => set('ghAlertSec', Number(e.target.value), 8));
  $('gh-alert-delay').addEventListener('change', (e) => set('ghAlertDelay', Number(e.target.value), 0));
  bool('gh-alert-sound', 'ghAlertSound', false);
  $('gh-refresh').addEventListener('change', (e) => { if (e.target.value) w.ghRefreshSec = Number(e.target.value); else delete w.ghRefreshSec; });
  $('gh-w-logos-btn').addEventListener('click', () => ghLogosDownload('gh-w-logos'));
  $('gh-w-logos-rm').addEventListener('click', ghLogosRemove);
  ghLogosStatus();
  $('gh-font').addEventListener('input', (e) => { w.ghFontPx = parseInt(e.target.value, 10); $('gh-font-val').textContent = w.ghFontPx + 'px'; });
  apiFetch('/api/scores/followed').then((r) => {
    const box = $('gh-teams');
    if (!box || !r || !Array.isArray(r.followed)) return;
    const cur = Array.isArray(w.ghTeams) && w.ghTeams.length ? w.ghTeams : (w.ghTeam ? [w.ghTeam] : []);      // the older single team shows ticked too
    box.innerHTML = r.followed.length ? r.followed.map((t) => { const k = t.league + ':' + t.id; return `<label style="display:flex;align-items:center;gap:6px;font-size:13px;margin:0"><input type="checkbox" class="gh-tm" value="${ghAttr(k)}" ${cur.includes(k) ? 'checked' : ''}> ${ghAttr(t.name)}</label>`; }).join('') : '<span style="font-size:12px;color:var(--muted)">Follow a team in Settings first.</span>';
    box.addEventListener('change', () => {
      const all = [...box.querySelectorAll('.gh-tm')], on = all.filter((c) => c.checked).map((c) => c.value);
      delete w.ghTeam;
      if (!on.length || on.length === all.length) delete w.ghTeams; else w.ghTeams = on;      // none or all ticked = every team I follow
    });
  });
}
