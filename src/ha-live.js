'use strict';
// Live connection to Home Assistant: one websocket, subscribed to state changes, so the wall updates when something changes instead of on a poll.
//
// How it fits: the display asks /api/ha/state/<id> for every entity it shows (src/ha-areas.js calls touch(id) there), and that is how this module knows which
// entities matter, without scanning layouts. A state_changed event for a watched entity refreshes the same cache that route reads (so the route answers
// from memory while the connection is up, with no request to Home Assistant) and, when what the wall would show actually changed, announces the topic
// 'ha-state' to the displays, which then run the refresh they already have. Nothing is added to the wall that polling did not already do; polling stays as
// the fallback whenever this connection is down (the route goes back to its short cache).
//
// Every state change, watched or not, is also passed to listeners (onChange), for features that react to Home Assistant (camera popups, conditions).
// Created first (the state route needs touch()), started once the cache exists. Covered by test/api/ha-live.test.js.
module.exports = function registerHaLive({}) {
  const WATCH_MS = 10 * 60 * 1000;      // an entity nobody has asked for in this long is no longer watched
  const PING_MS = 30 * 1000, PONG_MS = 10 * 1000;
  const BROADCAST_MS = 400;             // changes within this window are announced together
  const CONFIG_CHECK_MS = Number(process.env.PIAZZA_HA_LIVE_CHECK_MS) || 15 * 1000;   // (the env var is for tests, which cannot wait 15 seconds)
  const BACKOFF_MAX_MS = 60 * 1000;
  const AUTH_RETRY_MS = 5 * 60 * 1000;

  const watched = new Map();            // entity id -> last time something asked for it
  const listeners = new Set();
  let deps = null;
  let sock = null, connected = false, since = 0, backoff = 1000;
  let cfgSig = '', retryTimer = null, pingTimer = null, pongTimer = null, cfgTimer = null, broadcastTimer = null;
  let nextId = 1, subscribeId = 0, pingId = 0;
  let announce = false;
  let lastError = '', lastEventAt = 0, events = 0, announced = 0, everConnected = false, loggedDown = false;

  const log = (m) => { try { console.log('[ha-live] ' + m); } catch {} };

  function touch(id) { if (id) watched.set(String(id), Date.now()); }
  function isWatched(id) { const t = watched.get(id); return !!t && Date.now() - t < WATCH_MS; }
  function isLive() { return connected; }
  function liveSince() { return connected ? since : 0; }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  function status() {
    return { configured: !!cfgSig, connected, since, watched: [...watched.keys()].filter(isWatched).length, events, announced, lastEventAt, lastError };
  }

  function config() {
    const base = String(deps.getSetting('ha_base_url') || '').trim(), token = String(deps.getSetting('ha_token') || '').trim();
    if (!base || !token) return null;
    let u;
    try { u = new deps.URL(base.replace(/\/+$/, '') + '/api/websocket'); } catch { return null; }
    if (u.protocol === 'http:') u.protocol = 'sock:'; else if (u.protocol === 'https:') u.protocol = 'wss:'; else return null;
    return { url: u.toString(), token };
  }

  function clearTimers() {
    for (const t of [pingTimer, pongTimer]) if (t) clearTimeout(t);
    pingTimer = pongTimer = null;
  }

  function dropLiveEntries() {
    // events may have been missed while down: nothing in the cache can be trusted as current any more
    for (const [id, e] of deps.haStateCache) if (e && e.live) deps.haStateCache.delete(id);
  }

  function closeSocket() {
    clearTimers();
    const s = sock; sock = null;
    if (s) { try { s.removeAllListeners(); s.on('error', () => {}); s.terminate(); } catch {} }
    if (connected) { connected = false; dropLiveEntries(); }
  }

  function scheduleRetry(ms) {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, ms);
    if (retryTimer.unref) retryTimer.unref();
  }

  function failed(reason, retryMs) {
    const wasConnected = connected;
    closeSocket();
    lastError = reason;
    if (wasConnected) log('disconnected (' + reason + '), polling until it is back');
    else if (!loggedDown) { log('not connected (' + reason + '), polling instead'); }
    loggedDown = true;
    const wait = retryMs || backoff;
    backoff = Math.min(BACKOFF_MAX_MS, backoff * 2);
    scheduleRetry(wait + Math.floor(Math.random() * 500));
  }

  function heartbeat() {
    if (!sock || !connected) return;
    pingId = nextId++;
    try { sock.send(JSON.stringify({ id: pingId, type: 'ping' })); } catch { return failed('connection lost'); }
    pongTimer = setTimeout(() => failed('no answer to a ping'), PONG_MS);
    if (pongTimer.unref) pongTimer.unref();
  }

  function scheduleAnnounce() {
    announce = true;
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      if (!announce) return;
      announce = false; announced++;
      try { deps.broadcastUpdate('ha-state'); } catch {}
    }, BROADCAST_MS);
    if (broadcastTimer.unref) broadcastTimer.unref();
  }

  function onStateChanged(ev) {
    events++; lastEventAt = Date.now();
    const id = ev && ev.entity_id;
    if (!id) return;
    for (const fn of listeners) { try { fn(id, ev.new_state || null, ev.old_state || null); } catch {} }
    if (!isWatched(id)) return;
    const prev = deps.haStateCache.get(id);
    if (!ev.new_state) { deps.haStateCache.delete(id); scheduleAnnounce(); return; }
    const data = deps.trimHaState(ev.new_state);
    const now = Date.now();
    deps.haStateCache.set(id, { data, fetchedAt: now, live: true, liveAt: now });
    // what the wall would show: only announce when that differs (a change that is only a timestamp or a hidden attribute wakes nobody)
    if (!prev || JSON.stringify(prev.data) !== JSON.stringify(data)) scheduleAnnounce();
  }

  function onMessage(raw) {
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'auth_required') {
      const c = config();
      try { sock.send(JSON.stringify({ type: 'auth', access_token: c ? c.token : '' })); } catch {}
    } else if (m.type === 'auth_ok') {
      connected = true; since = Date.now(); backoff = 1000; lastError = ''; loggedDown = false;
      dropLiveEntries();
      subscribeId = nextId++;
      try { sock.send(JSON.stringify({ id: subscribeId, type: 'subscribe_events', event_type: 'state_changed' })); } catch {}
      if (!everConnected) log('connected'); else log('reconnected');
      everConnected = true;
      pingTimer = setTimeout(function tick() { heartbeat(); pingTimer = setTimeout(tick, PING_MS); if (pingTimer.unref) pingTimer.unref(); }, PING_MS);
      if (pingTimer.unref) pingTimer.unref();
      // anything the wall is showing may have moved while we were not listening
      scheduleAnnounce();
    } else if (m.type === 'auth_invalid') {
      failed('Home Assistant rejected the token', AUTH_RETRY_MS);
    } else if (m.type === 'pong' && m.id === pingId) {
      if (pongTimer) { clearTimeout(pongTimer); pongTimer = null; }
    } else if (m.type === 'event' && m.id === subscribeId && m.event && m.event.event_type === 'state_changed') {
      onStateChanged(m.event.data);
    } else if (m.type === 'result' && m.id === subscribeId && m.success === false) {
      failed('Home Assistant refused the subscription');
    }
  }

  function connect() {
    retryTimer = null;
    if (deps.IS_DEMO) return;
    const c = config();
    cfgSig = c ? c.url + '|' + c.token : '';
    if (!c) { closeSocket(); lastError = ''; return; }          // nothing configured: stay idle, the config check wakes us when it is
    closeSocket();
    let s;
    try { s = new deps.WebSocketClient(c.url, { handshakeTimeout: 8000 }); } catch (e) { return failed('bad address'); }
    sock = s;
    s.on('message', (d) => { if (sock === s) onMessage(d); });
    s.on('error', (e) => { if (sock === s) failed(String((e && e.message) || e).slice(0, 80)); });
    s.on('close', () => { if (sock === s) failed('connection closed'); });
  }

  function start(d) {
    deps = d;
    if (deps.IS_DEMO || !deps.WebSocketClient) return;   // no sock module: polling stays as it was
    // the saved address or token changed (or was just set up): connect to the new one
    cfgTimer = setInterval(() => {
      const c = config();
      const sig = c ? c.url + '|' + c.token : '';
      if (sig !== cfgSig) { backoff = 1000; connect(); }
    }, CONFIG_CHECK_MS);
    if (cfgTimer.unref) cfgTimer.unref();
    connect();
  }

  function stop() {
    if (retryTimer) clearTimeout(retryTimer);
    if (cfgTimer) clearInterval(cfgTimer);
    if (broadcastTimer) clearTimeout(broadcastTimer);
    retryTimer = cfgTimer = broadcastTimer = null;
    closeSocket();
  }

  return { touch, isLive, liveSince, onChange, status, start, stop };
};
