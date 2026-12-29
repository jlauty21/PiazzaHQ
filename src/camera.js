'use strict';
// Camera streaming: the managed go2rtc helper (download, start / stop / reload, config), the camera list routes, live frames and the browser WebSocket proxy.
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api/cameras.test.js and test/unit/camera-pure.test.js.
module.exports = function registerCamera({ path, http, fs, crypto, IS_WIN, WebSocketClient, app, demoCleanText, dataPath, db, extractZip, requestIsRemote, remoteGateEnabled, findRemoteSession, broadcastUpdate, downloadFile, getSetting, haWsRequest, haRequest, URL, spawn }) {
  // The "camera" layout widget shows a live RTSP / ONVIF / Home Assistant camera
  // on the wall. Browsers can't play RTSP, so a local go2rtc process ingests each
  // camera once and repackages it (WebRTC / MSE / MJPEG) for the browser. go2rtc's
  // own HTTP API binds to 127.0.0.1 and is NEVER exposed: the browser reaches
  // exactly one thing — the WebSocket at /api/camera/:id/ws, reverse-proxied to
  // go2rtc's /api/ws?src=cam_<id> (that single socket carries WebRTC signalling,
  // MSE and MJPEG) — plus /api/camera/:id/frame.jpeg for a poster still. Stream
  // URLs (which routinely embed rtsp://user:pass@host) live only in the cameras
  // table and go2rtc.yaml on disk, never in an API response.

  // The binary is bundled by install.sh (Pi), the Docker image, and the Windows
  // installer. When an install updates code-only through the in-app updater the
  // binary won't be there — ensureGo2rtcBinary() below downloads the pinned build
  // on first camera use so it self-heals on every platform. Keep this version +
  // the sha256 map in step with scripts/go2rtc-version.sh on a bump.
  const GO2RTC_VERSION = 'v1.9.14';
  const GO2RTC_SHA256 = {
    go2rtc_linux_amd64: '32d616af226bd731678ffde328b94cfb94e30339bfefc469cfb76323144615a6',
    go2rtc_linux_arm64: '359fabade8a7a51e81a55fe6df6b0ef81764a5e1d63179577534eaaa71904b50',
    go2rtc_linux_arm:   '4d7e1639af5a2722a28e864468fd8099b3c1682565446c798bf9e3b38fde12e4',
    go2rtc_linux_armv6: '4dc20370556b29f3a90f4c7a09dcd95472c8f74cca56d4d1fb91f32bdd15174c',
    go2rtc_linux_i386:  '12a114d19fc9fba1b3541cf7c6bb9b01896a6845f31285ec77269e2e7c613885',
    'go2rtc_win64.zip':     'dd4167d75cb04abe618855b7c71f8658bd009f60c1a71835d134d2c11c939907',
    'go2rtc_win_arm64.zip': '814be0f6d8669025c7bccdd1f026ffaf613abae5352239f4ec84de543b94594a',
    'go2rtc_win32.zip':     '6fafb817477f4d34e5edfd8bb3c547151dfc5c404bde41e274db146b17ed5c03',
    'go2rtc_mac_amd64.zip': '9b0b9a27a4dc3a5b8b93376e7e8fc2787c6af624a512842622be84aec0171c7a',
    'go2rtc_mac_arm64.zip': '919b78adc759d6b3883d1e1b2ac915ac0985bb903ff1897b4d228527bd64690c',
  };
  // process.arch/platform -> release asset name (or null for an arch with no build).
  function go2rtcAssetName() {
    const a = process.arch, p = process.platform;
    if (p === 'linux') {
      if (a === 'x64') return 'go2rtc_linux_amd64';
      if (a === 'arm64') return 'go2rtc_linux_arm64';
      if (a === 'arm') return 'go2rtc_linux_arm';   // Node reports 'arm' for v6 and v7; the v7 build covers Pi 2+
      if (a === 'ia32') return 'go2rtc_linux_i386';
      return null;
    }
    if (p === 'win32') {
      if (a === 'x64') return 'go2rtc_win64.zip';
      if (a === 'arm64') return 'go2rtc_win_arm64.zip';
      if (a === 'ia32') return 'go2rtc_win32.zip';
      return null;
    }
    if (p === 'darwin') return a === 'arm64' ? 'go2rtc_mac_arm64.zip' : 'go2rtc_mac_amd64.zip';
    return null;
  }

  const GO2RTC_BIN_NAME = IS_WIN ? 'go2rtc.exe' : 'go2rtc';
  // bin/ next to server.js, where the installers put it. (Not src/bin: an update replaces src/, so the helper had to be downloaded again after every one.)
  const GO2RTC_BIN_DIR = path.join(__dirname, '..', 'bin');
  const GO2RTC_BIN_PATH = path.join(GO2RTC_BIN_DIR, GO2RTC_BIN_NAME);
  function go2rtcBinReady() { try { return fs.existsSync(GO2RTC_BIN_PATH); } catch { return false; } }
  const GO2RTC_CONFIG_PATH = dataPath('go2rtc.yaml');
  const GO2RTC_WEBRTC_PORT = 8555; // fixed local UDP port for WebRTC media (single-box case)
  function go2rtcPort() {
    const p = parseInt(getSetting('go2rtc_port'), 10);
    return Number.isFinite(p) && p > 0 && p < 65536 ? p : 1984;
  }

  const CAMERA_URL_SCHEMES = new Set(['rtsp', 'rtsps', 'rtmp', 'rtmps', 'http', 'https', 'onvif', 'hls']);
  // Validate + normalise a camera source. Returns { ok, value } | { ok:false, error }.
  // This is the whole SSRF story on the input side: the browser never causes a
  // server-side fetch (it only talks to /api/camera/*), and the only URL the
  // server hands onward is this one, to the local go2rtc — same trust class as
  // ha_base_url / the SMTP host / an iCal feed URL. We don't allowlist hosts (it
  // breaks legitimate NVRs on odd subnets), but we do bound the scheme and block
  // the cloud metadata address, the one target that turns "fetch a URL" into a
  // credential-theft primitive on a hosted box.
  function validateCameraUrl(kind, raw) {
    const s = (raw || '').toString().trim();
    if (kind === 'ha') {
      return /^ha:camera\.[a-z0-9_]+$/.test(s)
        ? { ok: true, value: s }
        : { ok: false, error: 'Home Assistant cameras must be ha:camera.<entity_id>' };
    }
    let u;
    try { u = new URL(s); } catch { return { ok: false, error: 'That is not a valid URL' }; }
    const scheme = u.protocol.replace(/:$/, '').toLowerCase();
    if (!CAMERA_URL_SCHEMES.has(scheme)) {
      return { ok: false, error: `Unsupported "${scheme}:" — use rtsp / rtsps / http / https / onvif / rtmp` };
    }
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal' || host === 'metadata') {
      return { ok: false, error: 'That address is not allowed' };
    }
    return { ok: true, value: s };
  }

  // ── go2rtc process management ──
  let _go2rtc = null;              // the child process, or null
  let _go2rtcRestartTID = null;
  let _go2rtcBackoff = 1000;
  let _go2rtcStarting = false;
  let _go2rtcUnavailable = false;    // spawn failed for a non-arch reason
  let _go2rtcUnsupportedArch = false; // no go2rtc build for this platform/arch — permanent
  let _go2rtcDownloading = false;    // fetching the binary right now
  let _go2rtcDownloadPromise = null; // in-flight download, so concurrent callers share it
  let _go2rtcStopRequested = false;
  let _go2rtcWantImmediateRespawn = false;
  const _haStreamCache = new Map(); // entity_id -> { url, at }

  // Make sure bin/go2rtc exists — download + sha256-verify the pinned build for
  // this platform if it doesn't. Self-swallowing; sets _go2rtcUnsupportedArch /
  // _go2rtcUnavailable on a permanent / transient failure. Returns true once the
  // binary is present and ready.
  async function ensureGo2rtcBinary() {
    if (go2rtcBinReady()) return true;
    if (_go2rtcUnsupportedArch) return false;
    if (_go2rtcDownloadPromise) return _go2rtcDownloadPromise;
    const asset = go2rtcAssetName();
    const sha = asset && GO2RTC_SHA256[asset];
    if (!asset || !sha) {
      _go2rtcUnsupportedArch = true;
      console.error(`[go2rtc] no build for ${process.platform}/${process.arch} — the Camera widget is unavailable on this device`);
      return false;
    }
    _go2rtcDownloadPromise = (async () => {
      _go2rtcDownloading = true;
      const url = `https://github.com/AlexxIT/go2rtc/releases/download/${GO2RTC_VERSION}/${asset}`;
      const binDir = GO2RTC_BIN_DIR;
      const tmp = path.join(binDir, `.go2rtc.download.${process.pid}`);
      try {
        fs.mkdirSync(binDir, { recursive: true });
        console.log(`[go2rtc] downloading ${GO2RTC_VERSION} (${asset})…`);
        await downloadFile(url, tmp, 120000);
        const got = crypto.createHash('sha256').update(fs.readFileSync(tmp)).digest('hex');
        if (got !== sha) throw new Error(`sha256 mismatch (expected ${sha}, got ${got})`);
        if (asset.endsWith('.zip')) {
          const exDir = path.join(binDir, '.go2rtc.extract');
          fs.rmSync(exDir, { recursive: true, force: true });
          extractZip(tmp, exDir);
          // the zip holds a single go2rtc / go2rtc.exe
          const found = fs.readdirSync(exDir).find((f) => f === GO2RTC_BIN_NAME) || fs.readdirSync(exDir)[0];
          fs.renameSync(path.join(exDir, found), GO2RTC_BIN_PATH);
          fs.rmSync(exDir, { recursive: true, force: true });
          fs.rmSync(tmp, { force: true });
        } else {
          fs.renameSync(tmp, GO2RTC_BIN_PATH);
        }
        if (!IS_WIN) { try { fs.chmodSync(GO2RTC_BIN_PATH, 0o755); } catch {} }
        _go2rtcUnavailable = false;
        console.log('[go2rtc] binary ready');
        return true;
      } catch (e) {
        try { fs.rmSync(tmp, { force: true }); } catch {}
        _go2rtcUnavailable = true; // transient — a later reload retries
        console.error('[go2rtc] binary download failed (Camera widget unavailable for now): ' + e.message);
        return false;
      } finally {
        _go2rtcDownloading = false;
        _go2rtcDownloadPromise = null;
      }
    })();
    return _go2rtcDownloadPromise;
  }

  function anyLayoutHasCamera() {
    try {
      for (const r of db.prepare(`SELECT widgets FROM layouts`).all()) {
        const arr = JSON.parse(r.widgets || '[]');
        if (Array.isArray(arr) && arr.some(w => w && w.type === 'camera' && w.camId)) return true;
      }
    } catch {}
    return false;
  }

  function cameraServiceState() {
    if (getSetting('camera_service_autostart') === '0') return 'disabled';
    if (_go2rtcDownloading) return 'downloading';
    if (_go2rtcUnsupportedArch || _go2rtcUnavailable) return 'unavailable';
    if (_go2rtc) return 'running';
    if (anyLayoutHasCamera()) return 'starting';
    return 'stopped';
  }

  // Ask Home Assistant for a playable stream source for a camera entity. Prefers
  // the WebSocket `camera/stream` command (yields an HA-proxied HLS URL whose
  // token is in the path — no LLAT exposure). Cached ~5 min. null = unresolvable
  // (the widget then shows "offline"; the user can add it as a direct RTSP URL).
  async function resolveHaCameraSource(entityId) {
    const cached = _haStreamCache.get(entityId);
    if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.url;
    const base = getSetting('ha_base_url'), token = getSetting('ha_token');
    if (!base || !token || !WebSocketClient) return null;
    let url = null;
    try {
      const r = await haWsRequest(base, token, [{ type: 'camera/stream', entity_id: entityId }]);
      const result = r && r['camera/stream'];
      if (result && result.url) {
        url = /^(https?|rtsps?):/.test(result.url)
          ? result.url
          : base.replace(/\/+$/, '') + result.url; // HA returns a relative /api/hls/... path
      }
    } catch {}
    _haStreamCache.set(entityId, { url, at: Date.now() });
    return url;
  }

  async function buildGo2rtcConfig() {
    const streams = {};
    for (const c of db.prepare(`SELECT * FROM cameras`).all()) {
      let src = c.url;
      if (c.kind === 'ha') {
        src = await resolveHaCameraSource(c.url.slice(3));
        if (!src) continue; // unresolvable — skip; widget shows offline
      }
      streams[`cam_${c.id}`] = src;
      if (c.kind !== 'ha' && c.url_hd) streams[`cam_${c.id}_hd`] = c.url_hd;   // the sharper address for full screen; go2rtc only connects to it while someone watches
    }
    return streams;
  }
  function toGo2rtcYaml(streams) {
    const q = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    const lines = [
      'api:', `  listen: ${q('127.0.0.1:' + go2rtcPort())}`,
      'rtsp:', '  listen: ""',
      'webrtc:', `  listen: ":${GO2RTC_WEBRTC_PORT}"`, '  candidates:', `    - ${q('127.0.0.1:' + GO2RTC_WEBRTC_PORT)}`,
      'log:', '  level: "warn"',
      'streams:',
    ];
    for (const [k, v] of Object.entries(streams)) lines.push(`  ${k}: ${q(v)}`);
    return lines.join('\n') + '\n';
  }

  function _go2rtcLog(buf) {
    String(buf).split(/\r?\n/).filter(Boolean).forEach((l) => console.log('[go2rtc] ' + l));
  }
  function startCameraService() {
    if (_go2rtc || _go2rtcStarting) return;
    // Prefer the bundled/downloaded binary; fall back to a bare command in case
    // go2rtc is on PATH (a hand-rolled install).
    const bin = go2rtcBinReady() ? GO2RTC_BIN_PATH : GO2RTC_BIN_NAME;
    _go2rtcStarting = true;
    _go2rtcStopRequested = false;
    let child;
    try {
      child = spawn(bin, ['-config', GO2RTC_CONFIG_PATH], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      _go2rtcStarting = false; _go2rtcUnavailable = true;
      console.error('[go2rtc] could not start — camera widgets will show "unavailable": ' + e.message);
      return;
    }
    child.on('error', (e) => {
      _go2rtcStarting = false;
      if (e.code === 'ENOENT') { _go2rtcUnavailable = true; console.error('[go2rtc] binary not found — cameras unavailable on this device'); }
      else console.error('[go2rtc] process error: ' + e.message);
    });
    child.stdout.on('data', _go2rtcLog);
    child.stderr.on('data', _go2rtcLog);
    child.on('spawn', () => {
      _go2rtcStarting = false; _go2rtcUnavailable = false; _go2rtcBackoff = 1000;
      console.log(`[go2rtc] started (pid ${child.pid}, api 127.0.0.1:${go2rtcPort()})`);
    });
    child.on('exit', (code, sig) => {
      console.log(`[go2rtc] exited (code ${code}${sig ? ', signal ' + sig : ''})`);
      _go2rtc = null; _go2rtcStarting = false;
      if (_go2rtcStopRequested && !_go2rtcWantImmediateRespawn) { _go2rtcStopRequested = false; return; }
      const immediate = _go2rtcWantImmediateRespawn;
      _go2rtcWantImmediateRespawn = false; _go2rtcStopRequested = false;
      if (getSetting('camera_service_autostart') === '0' || !anyLayoutHasCamera()) return;
      const delay = immediate ? 200 : _go2rtcBackoff;
      if (!immediate) _go2rtcBackoff = Math.min(_go2rtcBackoff * 2, 15000);
      _go2rtcRestartTID = setTimeout(() => { _go2rtcRestartTID = null; startCameraService(); }, delay);
    });
    _go2rtc = child;
  }
  function stopCameraService(reason) {
    if (_go2rtcRestartTID) { clearTimeout(_go2rtcRestartTID); _go2rtcRestartTID = null; }
    if (!_go2rtc) return;
    console.log('[go2rtc] stopping (' + (reason || 'requested') + ')');
    _go2rtcStopRequested = true; _go2rtcWantImmediateRespawn = false;
    try { _go2rtc.kill(); } catch {}
  }
  // Rewrite the config and make go2rtc pick it up: kill + immediate respawn when
  // it's running (go2rtc reads its config only at startup — no reliable partial
  // reload), a fresh start when it wasn't. No-ops (and stops the service) when
  // nothing needs a camera or the hard off-switch is set.
  async function reloadCameraService() {
    try {
      if (getSetting('camera_service_autostart') === '0') { stopCameraService('service disabled'); return; }
      if (!anyLayoutHasCamera()) { stopCameraService('no camera widgets'); return; }
      let yaml;
      try { yaml = toGo2rtcYaml(await buildGo2rtcConfig()); }
      catch (e) { console.error('[go2rtc] config build failed: ' + e.message); return; }
      try { fs.writeFileSync(GO2RTC_CONFIG_PATH, yaml); }
      catch (e) { console.error('[go2rtc] config write failed: ' + e.message); return; }
      if (_go2rtc) {
        _go2rtcWantImmediateRespawn = true;
        try { _go2rtc.kill(); } catch {}
      } else {
        // Bundled by the installer / image; downloaded on demand otherwise so a
        // code-only in-app update still ends up with a working Camera widget.
        const ready = await ensureGo2rtcBinary();
        if (ready) startCameraService();
      }
    } catch (e) {
      console.error('[go2rtc] reload error: ' + e.message);
    }
  }
  // A camera widget exists but the service isn't up (typically a first-run
  // binary download that failed while offline) — retry periodically so it
  // self-heals once the network is back. Cheap: no-ops unless all conditions hold.
  setInterval(() => {
    if (!_go2rtc && !_go2rtcStarting && !_go2rtcDownloading && !_go2rtcUnsupportedArch
        && getSetting('camera_service_autostart') !== '0' && anyLayoutHasCamera()) {
      reloadCameraService();
    }
  }, 20 * 60 * 1000);
  function go2rtcApi(method, pathname, timeout = 4000) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port: go2rtcPort(), path: pathname, method, timeout },
        (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => {
          if (r.statusCode >= 400) return reject(new Error('go2rtc ' + r.statusCode));
          try { resolve(d ? JSON.parse(d) : null); } catch { resolve(null); }
        }); }
      );
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('go2rtc timeout')));
      req.end();
    });
  }

  // WebSocket reverse-proxy: /api/camera/:id/ws  <->  ws://127.0.0.1:<port>/api/ws?src=cam_<id>   (with ?q=hd: cam_<id>_hd, the address for full screen)
  let _camWss = null;
  function attachCameraWsProxy(server) {
    if (!WebSocketClient || _camWss) return;
    const WSS = WebSocketClient.Server || WebSocketClient.WebSocketServer;
    if (!WSS) return;
    _camWss = new WSS({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      let pathname, wantHd;
      try { const u = new URL(req.url, 'http://localhost'); pathname = u.pathname; wantHd = u.searchParams.get('q') === 'hd'; } catch { return; }
      const m = pathname.match(/^\/api\/camera\/(\d+)\/ws$/);
      if (!m) return; // not ours — leave the socket for any other handler
      // Upgrades never pass through Express middleware, so the remote login
      // gate never sees them. Camera media stays off the remote path entirely.
      if (remoteGateEnabled(req) && (requestIsRemote(req) || !findRemoteSession(req))) { socket.destroy(); return; }
      const id = parseInt(m[1], 10);
      const cam = db.prepare(`SELECT * FROM cameras WHERE id = ?`).get(id);
      if (!cam) { socket.destroy(); return; }
      const src = `cam_${id}` + (wantHd && cam.kind !== 'ha' && cam.url_hd ? '_hd' : '');      // ?q=hd: the full-screen address, or the normal one when there is none
      _camWss.handleUpgrade(req, socket, head, (client) => {
        let upstream;
        try { upstream = new WebSocketClient(`ws://127.0.0.1:${go2rtcPort()}/api/ws?src=${src}`); }
        catch { try { client.close(); } catch {} return; }
        const closeBoth = () => { try { client.close(); } catch {} try { upstream.close(); } catch {} };
        // The player sends its request the moment it is connected, which can be before go2rtc has answered here: keep it until then. (It used to be lost, and the picture stayed black.)
        let early = [];
        client.on('message', (d, isBinary) => { if (early) { if (early.length < 50) early.push([d, isBinary]); return; } try { upstream.send(d, { binary: isBinary }); } catch {} });
        upstream.on('open', () => {
          const q = early; early = null;
          q.forEach(([d, isBinary]) => { try { upstream.send(d, { binary: isBinary }); } catch {} });
          upstream.on('message', (d, isBinary) => { try { client.send(d, { binary: isBinary }); } catch {} });
        });
        upstream.on('error', closeBoth);
        upstream.on('close', closeBoth);
        client.on('error', closeBoth);
        client.on('close', closeBoth);
      });
    });

    // Live video of a Home Assistant camera that only offers WebRTC (Google Nest cameras do): /api/camera/:id/ha-webrtc.
    // The page makes a WebRTC offer and sends it here; this opens one connection to Home Assistant, passes the offer on (camera/webrtc/offer) and hands the answer back.
    // The video itself then flows between the page and the camera's service, not through here. Home Assistant ends the camera session when its connection closes, so the
    // connection stays open for as long as the page watches. The token never leaves the server. Messages from the page: { type: "offer", sdp } and { type: "candidate", candidate };
    // to the page: { type: "config", iceServers, getCandidatesUpfront, dataChannel }, { type: "answer", sdp }, { type: "candidate", candidate } and { type: "error", message }.
    const HA_RTC_MAX = 4, HA_RTC_MAX_MS = 15 * 60 * 1000;
    let _haRtcOpen = 0;
    function relayHaWebrtc(client, entityId) {
      const send = (o) => { try { client.send(JSON.stringify(o)); } catch {} };
      const fail = (message) => { send({ type: 'error', message }); try { client.close(); } catch {} };
      const base = getSetting('ha_base_url'), token = getSetting('ha_token');
      if (!base || !token) return fail('Home Assistant is not set up.');
      if (_haRtcOpen >= HA_RTC_MAX) return fail('Too many cameras are open at once. Close one and try again.');
      let wsUrl;
      try { const u = new URL(String(base).replace(/\/+$/, '')); wsUrl = (u.protocol === 'https:' ? 'wss' : 'ws') + '://' + u.host + '/api/websocket'; } catch { return fail('The Home Assistant address is not valid.'); }
      let ha;
      try { ha = new WebSocketClient(wsUrl); } catch (e) { return fail('Could not reach Home Assistant.'); }
      _haRtcOpen++;
      let closed = false, nextId = 1, configId = 0, offerId = 0, sessionId = '';
      const waiting = [];                                          // messages from the page that came before Home Assistant was ready or before the session was known
      const close = () => {
        if (closed) return; closed = true; _haRtcOpen--; clearTimeout(cap);
        try { client.close(); } catch {} try { ha.close(); } catch {}
      };
      const cap = setTimeout(close, HA_RTC_MAX_MS);
      const haSend = (o) => { try { ha.send(JSON.stringify(o)); } catch {} };
      const handle = (m) => {
        if (m.type === 'offer' && typeof m.sdp === 'string' && m.sdp.length < 20000 && !offerId) { offerId = nextId++; haSend({ id: offerId, type: 'camera/webrtc/offer', entity_id: entityId, offer: m.sdp }); }
        else if (m.type === 'candidate' && m.candidate && typeof m.candidate === 'object') {
          if (!sessionId) { waiting.push(m); return; }
          haSend({ id: nextId++, type: 'camera/webrtc/candidate', entity_id: entityId, session_id: sessionId, candidate: { candidate: String(m.candidate.candidate || ''), sdpMid: m.candidate.sdpMid, sdpMLineIndex: m.candidate.sdpMLineIndex } });
        }
      };
      let ready = false;
      client.on('message', (raw) => { let m; try { m = JSON.parse(raw); } catch { return; } if (!ready) waiting.push(m); else handle(m); });
      ha.on('message', (raw) => {
        let m; try { m = JSON.parse(raw); } catch { return; }
        if (m.type === 'auth_required') haSend({ type: 'auth', access_token: token });
        else if (m.type === 'auth_invalid') { fail('Home Assistant did not accept the saved token.'); close(); }
        else if (m.type === 'auth_ok') { configId = nextId++; haSend({ id: configId, type: 'camera/webrtc/get_client_config', entity_id: entityId }); }
        else if (m.id === configId && m.type === 'result') {
          const c = (m.success && m.result) || {}, conf = c.configuration || {};
          send({ type: 'config', iceServers: Array.isArray(conf.iceServers) ? conf.iceServers : [], getCandidatesUpfront: !!c.getCandidatesUpfront, dataChannel: typeof c.dataChannel === 'string' ? c.dataChannel.slice(0, 40) : '' });
          ready = true; const q = waiting.splice(0); q.forEach(handle);
        } else if (offerId && m.id === offerId) {
          if (m.type === 'event' && m.event) {
            const e = m.event;
            if (e.type === 'session') { sessionId = String(e.session_id || ''); const q = waiting.splice(0); q.forEach(handle); }
            else if (e.type === 'answer') send({ type: 'answer', sdp: e.answer });
            else if (e.type === 'candidate') send({ type: 'candidate', candidate: e.candidate });
            else if (e.type === 'error') { fail(String(e.message || e.code || 'The camera did not answer.').slice(0, 160)); close(); }
          } else if (m.type === 'result' && m.success === false) { fail(String((m.error && m.error.message) || 'The camera did not answer.').slice(0, 160)); close(); }
        }
      });
      ha.on('error', () => { fail('Could not reach Home Assistant.'); close(); });
      ha.on('close', close);
      client.on('error', close);
      client.on('close', close);
    }
    server.on('upgrade', (req, socket, head) => {
      let pathname;
      try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return; }
      const m = pathname.match(/^\/api\/camera\/(\d+)\/ha-webrtc$/);
      if (!m) return;
      if (remoteGateEnabled(req) && (requestIsRemote(req) || !findRemoteSession(req))) { socket.destroy(); return; }
      const cam = db.prepare(`SELECT * FROM cameras WHERE id = ?`).get(parseInt(m[1], 10));
      if (!cam || cam.kind !== 'ha' || !/^ha:camera\.[a-z0-9_]+$/.test(cam.url)) { socket.destroy(); return; }
      _camWss.handleUpgrade(req, socket, head, (client) => relayHaWebrtc(client, cam.url.slice(3)));
    });
  }

  // ── Camera API ──
  function redactCamera(c) {
    let host_hint = '';
    if (c.kind === 'ha') host_hint = c.url.slice(3);
    else { try { host_hint = new URL(c.url).host; } catch {} }
    return { id: c.id, name: c.name, kind: c.kind, url_set: !!c.url, hd_set: c.kind !== 'ha' && !!c.url_hd, host_hint, created_at: c.created_at };
  }

  // The second address (url_hd) is optional and only for cameras with an address of their own: what a screen plays when the camera fills it. '' = none.
  function validateHdUrl(kind, raw) {
    const s = (raw || '').toString().trim();
    if (!s || kind === 'ha') return { ok: true, value: '' };
    const v = validateCameraUrl('url', s);
    return v.ok ? v : { ok: false, error: 'The full-screen address does not look like a stream address.' };
  }

  app.get('/api/cameras', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(db.prepare(`SELECT * FROM cameras ORDER BY name COLLATE NOCASE, id`).all().map(redactCamera));
  });

  app.post('/api/cameras', (req, res) => {
    const b = req.body || {};
    const name = demoCleanText((b.name || '').toString().slice(0, 60), 60).trim();
    if (!name) return res.status(400).json({ error: 'name is required' });
    const kind = b.kind === 'ha' ? 'ha' : 'url';
    const v = validateCameraUrl(kind, b.url);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const hd = validateHdUrl(kind, b.url_hd);
    if (!hd.ok) return res.status(400).json({ error: hd.error });
    const r = db.prepare(`INSERT INTO cameras (name, kind, url, url_hd) VALUES (?, ?, ?, ?)`).run(name, kind, v.value, hd.value);
    broadcastUpdate('cameras');
    reloadCameraService();
    res.status(201).json(redactCamera(db.prepare(`SELECT * FROM cameras WHERE id = ?`).get(r.lastInsertRowid)));
  });

  app.put('/api/cameras/:id', (req, res) => {
    const existing = db.prepare(`SELECT * FROM cameras WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Camera not found' });
    const b = req.body || {};
    const sets = [], vals = [];
    if (b.name !== undefined) {
      const name = demoCleanText((b.name || '').toString().slice(0, 60), 60).trim();
      if (!name) return res.status(400).json({ error: 'name cannot be empty' });
      sets.push('name=?'); vals.push(name);
    }
    const kind = b.kind === 'ha' ? 'ha' : b.kind === 'url' ? 'url' : existing.kind;
    if (b.kind !== undefined) { sets.push('kind=?'); vals.push(kind); }
    const urlGiven = b.url !== undefined && (b.url || '').toString().trim() !== '';
    if (urlGiven) {
      const v = validateCameraUrl(kind, b.url);
      if (!v.ok) return res.status(400).json({ error: v.error });
      sets.push('url=?'); vals.push(v.value);
    } else if (kind !== existing.kind) {
      return res.status(400).json({ error: 'Changing the source type needs a new URL' });
    }
    // url_hd: null removes the full-screen address, blank keeps the saved one (the form never gets to see it), text replaces it. A Home Assistant camera has none.
    if (kind === 'ha' || b.url_hd === null) { if (existing.url_hd) { sets.push('url_hd=?'); vals.push(''); } }
    else if (b.url_hd !== undefined) {
      const hd = validateHdUrl(kind, b.url_hd);
      if (!hd.ok) return res.status(400).json({ error: hd.error });
      if (hd.value) { sets.push('url_hd=?'); vals.push(hd.value); }
    }
    if (!sets.length) return res.json(redactCamera(existing));
    vals.push(existing.id);
    db.prepare(`UPDATE cameras SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    broadcastUpdate('cameras');
    reloadCameraService();
    res.json(redactCamera(db.prepare(`SELECT * FROM cameras WHERE id = ?`).get(existing.id)));
  });

  // Whether a camera plays its sound on the wall displays: one household choice per camera, kept in the setting camera_sound ({ "<camera id>": true }). The speaker button on a
  // Camera widget, the Favorites card and the widget's settings all change it here. Under /api/cameras, so it is reachable from a display the same way the rest of the camera routes are.
  const soundMap = () => {
    let m = {};
    try { m = JSON.parse((db.prepare(`SELECT value FROM settings WHERE key = 'camera_sound'`).get() || {}).value || '{}'); } catch { m = {}; }
    return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  };
  const saveSoundMap = (m) => { db.prepare(`INSERT INTO settings (key, value) VALUES ('camera_sound', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(m)); broadcastUpdate('settings'); };
  app.put('/api/cameras/:id/sound', (req, res) => {
    const cam = db.prepare(`SELECT id FROM cameras WHERE id = ?`).get(req.params.id);
    if (!cam) return res.status(404).json({ error: 'Camera not found' });
    const m = soundMap();
    if (req.body && req.body.on) m[cam.id] = true; else delete m[cam.id];
    saveSoundMap(m);
    res.json({ ok: true, on: !!m[cam.id] });
  });

  app.delete('/api/cameras/:id', (req, res) => {
    const r = db.prepare(`DELETE FROM cameras WHERE id = ?`).run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Camera not found' });
    { const m = soundMap(); if (m[req.params.id]) { delete m[req.params.id]; saveSoundMap(m); } }      // a removed camera leaves no sound choice behind
    broadcastUpdate('cameras');
    reloadCameraService();
    res.json({ ok: true });
  });

  // Does go2rtc get video from this stream? The plain list of streams names a camera whether or not it can be reached, so ask with video=all: go2rtc then connects, says what it got and
  // hangs up. { ok, h265 }: h265 when that is the only video on offer, which many browsers cannot play. A stream it cannot open is an error here, not an answer.
  async function probeStream(src) {
    let s;
    try { s = await go2rtcApi('GET', `/api/streams?src=${src}&video=all`, 12000); }
    catch (e) { if (/^go2rtc (4|5)\d\d$/.test(e.message) || e.message === 'go2rtc timeout') return { ok: false }; throw e; }
    const producers = ((s && (s[src] || s)) || {}).producers;
    const got = (Array.isArray(producers) ? producers : []).filter((p) => p && !p.error);
    const video = got.flatMap((p) => (Array.isArray(p.medias) ? p.medias : [])).filter((m) => /^video/.test(m)).join(' ');
    return { ok: got.length > 0, h265: /H265/i.test(video) && !/H264|JPEG/i.test(video) };
  }

  app.get('/api/cameras/:id/test', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const id = parseInt(req.params.id, 10);
    const cam = db.prepare(`SELECT * FROM cameras WHERE id = ?`).get(id);
    if (!cam) return res.status(404).json({ error: 'Camera not found' });
    if (cam.kind === 'ha') {                                       // these play through Home Assistant, not go2rtc: ask it whether the camera is there
      try {
        const e = await haRequest('/api/states/' + encodeURIComponent(cam.url.slice(3)));
        if (!e || !e.state || e.state === 'unavailable') return res.json({ ok: false, error: 'Home Assistant says this camera is not available.' });
        return res.json({ ok: true });
      } catch (e) { return res.json({ ok: false, error: e.status === 404 ? 'Home Assistant does not have this camera.' : e.status === 401 ? 'Home Assistant did not accept the saved token.' : 'Could not reach Home Assistant.' }); }
    }
    const state = cameraServiceState();
    if (state === 'downloading') return res.json({ ok: false, error: 'Setting up the camera service — try again in a moment.' });
    if (state === 'unavailable') {
      return res.json({ ok: false, error: _go2rtcUnsupportedArch
        ? 'No camera service build for this device — run the server on Docker or Windows instead.'
        : "Couldn't set up the camera service (offline?). It will retry on its own." });
    }
    if (state === 'disabled') return res.json({ ok: false, error: 'The camera service is turned off in settings.' });
    try {
      const [normal, hd] = await Promise.all([probeStream(`cam_${id}`), cam.url_hd ? probeStream(`cam_${id}_hd`) : null]);
      if (!normal.ok) return res.json({ ok: false, error: 'The camera did not answer at this address.' });
      if (hd && !hd.ok) return res.json({ ok: false, error: 'The full-screen address did not answer. Full screen shows the normal picture.' });
      res.json(hd && hd.h265 ? { ok: true, note: 'The full-screen stream is H.265, which many screens cannot play. Choose H.264 in the camera.' } : { ok: true });
    } catch {
      res.json({ ok: false, error: 'The camera service is not responding.' });
    }
  });

  app.get('/api/camera/service', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ state: cameraServiceState() });
  });

  // Poster / last-frame still (also what the widget shows dimmed while
  // reconnecting). Proxied straight from go2rtc; never cached.
  app.get('/api/camera/:id/frame.jpeg', (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || !db.prepare(`SELECT id FROM cameras WHERE id = ?`).get(id)) return res.sendStatus(404);
    res.set('Cache-Control', 'no-store');
    const up = http.request(
      { host: '127.0.0.1', port: go2rtcPort(), path: `/api/frame.jpeg?src=cam_${id}`, method: 'GET', timeout: 10000 },
      (r) => {
        if (r.statusCode >= 400) { res.sendStatus(502); r.resume(); return; }
        res.status(200);
        if (r.headers['content-type']) res.set('Content-Type', r.headers['content-type']);
        r.pipe(res);
      }
    );
    up.on('error', () => { if (!res.headersSent) res.sendStatus(502); });
    up.on('timeout', () => up.destroy());
    up.end();
  });
  // _go2rtc (the running helper process) is reassigned inside this module, so it cannot be handed out by value: hand out a getter. The reader is the
  // process exit handler in server.js, which stops the helper.
  return { stopCameraService, reloadCameraService, attachCameraWsProxy, ensureGo2rtcBinary, getGo2rtcProc: () => _go2rtc };
};
