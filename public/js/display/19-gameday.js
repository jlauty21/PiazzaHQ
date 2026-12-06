// Game day: while a followed team plays, this screen switches itself to a display chosen in Settings > Game Hub > Game day, and goes back afterward.
// Nothing is saved: it is the same local, non-persisting switch the screen schedule uses (switchToLayoutTarget with the 'schedule-engine' tag), so the screen's own display is never
// overwritten and a reload simply starts from the normal display again. The window is the same as the widget's: from `leadMin` before kickoff, through the game, to `lingerMin` after the final.
// While it is engaged, scheduled switches wait (_gameDayEngaged, js/display/12-layout-switcher-pre.js). It never switches while someone is touching, typing, or in Live Edit.
// Config: GET /api/scores/gameday -> { enabled, leadMin, lingerMin, screens: { <screen id>: <display slug> } }. Scores come from the same hub call the widget uses (fetchGameHub).
const GD_CFG_MS = 5 * 60 * 1000, GD_TICK_MS = 30 * 1000, GD_HUB_MAX_AGE_MS = 45 * 1000;
let _gdCfg = null, _gdCfgAt = 0, _gdBusy = false;

async function gdLoadConfig() {
  try {
    const r = await fetch('/api/scores/gameday');
    if (r.ok) { _gdCfg = await r.json(); _gdCfgAt = Date.now(); }
  } catch (e) { /* keep the last config */ }
}
function gdMyDisplay() {
  if (!_gdCfg || !_gdCfg.enabled || !_gdCfg.screens || typeof SCREEN_ID === 'undefined' || !SCREEN_ID) return '';
  return _gdCfg.screens[SCREEN_ID] || '';
}
function gdWindowOpen() {
  const hub = state.gameHub;
  if (!hub || !hub.enabled || !(hub.followed || []).length) return false;
  const w = { ghVisibility: 'live', ghLeadMin: _gdCfg.leadMin, ghLingerMin: _gdCfg.lingerMin };
  return ghShouldShow(w, ghFollowedGames(hub, ''), Date.now());
}
async function gdTick() {
  if (_gdBusy || IS_PREVIEW) return;
  _gdBusy = true;
  try {
    if (!_gdCfg || Date.now() - _gdCfgAt > GD_CFG_MS) await gdLoadConfig();
    const slug = gdMyDisplay();
    if (!slug) { if (_gameDayEngaged && !editModeActive && !displayUserIsBusy()) { _gameDayEngaged = false; revertScheduleOverride(); } return; }
    if (!state.gameHub || Date.now() - (state.gameHubAt || 0) > GD_HUB_MAX_AGE_MS) await fetchGameHub();
    const open = gdWindowOpen();
    if (open && !_gameDayEngaged) {
      if (slug === DISPLAY_SLUG || editModeActive || displayUserIsBusy()) return;
      await switchToLayoutTarget({ type: 'display', id: slug }, 'schedule-engine');
      _gameDayEngaged = !!_scheduleOverrideActive;                  // only counts if the switch really happened; otherwise the next tick tries again
    } else if (!open && _gameDayEngaged) {
      if (editModeActive || displayUserIsBusy()) return;            // wait until nobody is using the screen
      _gameDayEngaged = false;
      revertScheduleOverride();
    }
  } finally { _gdBusy = false; }
}
setTimeout(() => { gdTick(); setInterval(gdTick, GD_TICK_MS); }, 10 * 1000);
