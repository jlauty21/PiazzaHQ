'use strict';
// Guest photo upload: a QR code on the screen (shown while a presentation runs) that lets people at a party, a class or a meeting add photos from their own
// phone. The QR opens /guest-upload?t=<token>, a small page with no sign-in; the token in the link is the whole key and it can only do ONE thing: add photos.
//
// How it is kept safe (guests are strangers who can see the screen, so everything here is built to fail closed):
//   * Off by default. The owner turns it on in Photos, picks how long it stays open (a few hours, a day, until turned off) and can make a new link at any time
//     (the old QR stops working at once).
//   * The token only reaches three public routes: check (is the link live?), photo (add one picture) and qr (what the display draws). Everything else in
//     /api/guest-upload (settings, approving, discarding) is behind the normal app sign-in like the rest of the app.
//   * Photos arrive switched OFF for the slideshow by default (the owner approves them in Photos); a guest can never put something on the wall straight away
//     unless the owner turned that approval off.
//   * Only real pictures: the file's first bytes must be a JPEG, PNG, GIF or WebP (the type the phone claims is not trusted), at most 20 MB each.
//   * Limits: a guest address can add 60 photos per 10 minutes and make 20 wrong guesses per 10 minutes, and no more than 300 photos can wait for approval.
//   * Host only: a mirror screen does not take uploads (its photos come from the host), so the QR is not shown there.
// Covered by test/api/guest-upload.test.js.
// What the QR opens ("target"): 'pi' = the upload page on this device (the default), or 'album' = the share link of the connected Google Photos album (src/google-album.js:
// a guest joins the album in Google Photos and adds photos there; the host copies them in by itself). Only offered while an album is connected.
module.exports = function registerGuestUploads({ crypto, path, fs, app, db, UPLOAD_DIR, multer, getSetting, setSetting, broadcastUpdate, getReachableAddresses, PORT, isSlave, albumLink }) {
  const MAX_BYTES = 20 * 1024 * 1024;
  const MAX_WAITING = 300;
  const PER_IP_PHOTOS = 60, PER_IP_BAD = 20, WINDOW_MS = 10 * 60 * 1000;
  const MAX_HOURS = 24 * 30;
  const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

  // ── settings ────────────────────────────────────────────────────────────────────────────────────────
  const enabled = () => getSetting('guest_upload_enabled') === '1';
  const until = () => Number(getSetting('guest_upload_until')) || 0;            // 0 = no end time
  const approve = () => getSetting('guest_upload_approve') !== '0';              // default: photos wait for the owner's OK
  const showQr = () => getSetting('guest_upload_qr') !== '0';                    // default: draw the QR during a presentation
  // How the QR overlay looks on the screen (owner's choice, Photos tab): a look (card / basic code only / poster), its size in percent of the standard one, which corner,
  // how see-through, three colors (panel, code, text) and an own heading. The code is drawn in the code color on the panel color, so those two must differ enough for a
  // phone to read it: a pair with too little contrast is refused (and the app warns while choosing).
  const CORNERS = ['bl', 'br', 'tl', 'tr'];
  const STYLES = ['card', 'basic', 'poster'];
  const HEX = /^#[0-9a-f]{6}$/i;
  const clampN = (v, lo, hi, d) => { if (v === '' || v === null || v === undefined) return d; const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
  const hexOr = (v, d) => (HEX.test(String(v || '')) ? String(v).toLowerCase() : d);
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const MIN_CONTRAST = 4;                                                       // a QR code needs a clear difference between its dark and light parts
  const cleanTitle = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  const look = () => ({
    style: STYLES.includes(getSetting('guest_upload_qr_style')) ? getSetting('guest_upload_qr_style') : 'card',
    size: clampN(getSetting('guest_upload_qr_size'), 50, 250, 100),
    corner: CORNERS.includes(getSetting('guest_upload_qr_corner')) ? getSetting('guest_upload_qr_corner') : 'bl',
    opacity: clampN(getSetting('guest_upload_qr_opacity'), 40, 100, 100),     // never fainter than 40%: a QR code that is too faint cannot be scanned
    bg: hexOr(getSetting('guest_upload_qr_bg'), '#ffffff'),
    fg: hexOr(getSetting('guest_upload_qr_fg'), '#000000'),
    text: hexOr(getSetting('guest_upload_qr_text'), '#141824'),
    title: cleanTitle(getSetting('guest_upload_qr_title')),
  });
  const isOpen = () => enabled() && (!until() || Date.now() < until());
  const target = () => (getSetting('guest_upload_target') === 'album' && albumLink && albumLink()) ? 'album' : 'pi';
  function token() {
    let t = getSetting('guest_upload_token');
    if (!t) { t = crypto.randomBytes(16).toString('base64url'); setSetting('guest_upload_token', t); }
    return t;
  }
  function tokenMatches(presented) {
    const mine = getSetting('guest_upload_token');
    if (typeof presented !== 'string' || !presented || !mine) return false;
    const a = Buffer.from(presented), b = Buffer.from(String(mine));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  // The address a GUEST can reach: the home-network address (never the Tailscale one, which only the owner's own devices have), or the address the owner typed.
  function baseUrl() {
    let a; try { a = getReachableAddresses(); } catch { return ''; }
    if (!a) return '';
    if (a.override) return a.base || '';
    if (a.lan) return `http://${a.lan}:${a.port || PORT}`;
    return a.base || '';
  }
  function guestUrl() {
    if (target() === 'album') return albumLink();
    const b = baseUrl(); return b ? `${b}/guest-upload?t=${token()}` : '';
  }
  const waitingCount = () => db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE source = 'guest' AND active = 0`).get().n;
  const guestCount = () => db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE source = 'guest'`).get().n;

  // ── per-address limits (in memory; a restart forgets them, which is fine) ────────────────────────────
  const hits = new Map();   // "kind|ip" -> [timestamps]
  function limited(kind, ip, max) {
    const key = kind + '|' + ip, now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
    if (list.length >= max) { hits.set(key, list); return true; }
    list.push(now); hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
    return false;
  }
  const peek = (kind, ip, max) => (hits.get(kind + '|' + ip) || []).filter((t) => Date.now() - t < WINDOW_MS).length >= max;
  const ipOf = (req) => String(req.socket && req.socket.remoteAddress || 'unknown');

  // ── what a file really is, from its first bytes ─────────────────────────────────────────────────────
  function sniff(file) {
    let fd, buf = Buffer.alloc(12);
    try { fd = fs.openSync(file, 'r'); fs.readSync(fd, buf, 0, 12, 0); } catch { return ''; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
    if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
    return '';
  }

  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, `photo_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${EXT[file.mimetype] || '.jpg'}`),
  });
  const upload = multer({
    storage,
    limits: { fileSize: MAX_BYTES, files: 1 },
    fileFilter: (req, file, cb) => {
      if (EXT[file.mimetype]) return cb(null, true);
      req.guestRejected = /hei[cf]/i.test(file.mimetype) ? 'heic' : 'type';
      cb(null, false);
    },
  });

  // ── public: the page, is the link live, the QR the display draws, and the upload ────────────────────
  app.get('/guest-upload', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(path.join(__dirname, '..', 'public', 'guest-upload.html'));
  });

  app.get('/api/guest-upload/check', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const ip = ipOf(req);
    if (isSlave()) return res.status(404).json({ ok: false, reason: 'closed' });
    if (peek('bad', ip, PER_IP_BAD)) return res.status(429).json({ ok: false, reason: 'slow' });
    if (!isOpen() || !tokenMatches(String(req.query.t || ''))) { limited('bad', ip, PER_IP_BAD); return res.status(403).json({ ok: false, reason: 'closed' }); }
    res.json({ ok: true, approve: approve() });
  });

  // What the wall display draws. The display page is open to the home network already, so it may read the link; a stranger on the internet cannot reach it.
  app.get('/api/guest-upload/qr', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (isSlave() || !isOpen() || !showQr()) return res.json({ show: false });
    const url = guestUrl();
    res.json({ show: !!url, url, approve: approve(), ...look() });
  });

  app.post('/api/guest-upload/photo', (req, res, next) => {
    const ip = ipOf(req);
    if (isSlave()) return res.status(503).json({ error: 'closed' });
    if (peek('bad', ip, PER_IP_BAD)) return res.status(429).json({ error: 'slow' });
    if (!isOpen() || !tokenMatches(String(req.headers['x-guest-token'] || ''))) { limited('bad', ip, PER_IP_BAD); return res.status(403).json({ error: 'closed' }); }
    if (limited('photo', ip, PER_IP_PHOTOS)) return res.status(429).json({ error: 'slow' });
    if (waitingCount() >= MAX_WAITING) return res.status(429).json({ error: 'full' });
    next();
  }, (req, res) => {
    upload.single('photo')(req, res, (err) => {
      const drop = () => { if (req.file) try { fs.unlinkSync(req.file.path); } catch {} };
      if (err) { drop(); return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'big' : 'bad' }); }
      if (!req.file) return res.status(415).json({ error: req.guestRejected === 'heic' ? 'heic' : 'type' });
      const real = sniff(req.file.path);
      if (!real) { drop(); return res.status(415).json({ error: 'type' }); }
      const wait = approve();
      const maxOrder = db.prepare(`SELECT MAX(sort_order) AS m FROM photos`).get().m || 0;
      db.prepare(`INSERT INTO photos (filename, label, tags, sort_order, active, source) VALUES (?, '', 'guest', ?, ?, 'guest')`).run(req.file.filename, maxOrder + 1, wait ? 0 : 1);
      broadcastUpdate('photos');
      res.status(201).json({ ok: true, waiting: wait });
    });
  });

  // ── the owner's side (behind the app sign-in) ───────────────────────────────────────────────────────
  function state() {
    const open = isOpen();
    return {
      enabled: enabled(), open, until: until() || null, approve: approve(), qr: showQr(), look: look(), target: target(), album_available: !!(albumLink && albumLink()),
      url: enabled() ? guestUrl() : '', waiting: waitingCount(), total: guestCount(),
      waiting_photos: db.prepare(`SELECT id, filename FROM photos WHERE source = 'guest' AND active = 0 ORDER BY id DESC LIMIT 24`).all().map((p) => ({ id: p.id, url: '/uploads/' + p.filename })),
      host_only: !!isSlave(),
    };
  }
  app.get('/api/guest-upload', (req, res) => res.json(state()));

  app.put('/api/guest-upload', (req, res) => {
    if (isSlave()) return res.status(400).json({ error: 'Photos are managed on the main screen.' });
    const b = req.body || {};
    if ('approve' in b) setSetting('guest_upload_approve', b.approve ? '1' : '0');
    if ('qr' in b) setSetting('guest_upload_qr', b.qr ? '1' : '0');
    if ('size' in b) { const n = Number(b.size); if (!Number.isFinite(n) || n < 50 || n > 250) return res.status(400).json({ error: 'size must be between 50 and 250' }); setSetting('guest_upload_qr_size', String(Math.round(n))); }
    if ('corner' in b) { if (!CORNERS.includes(b.corner)) return res.status(400).json({ error: 'corner must be bl, br, tl or tr' }); setSetting('guest_upload_qr_corner', b.corner); }
    if ('opacity' in b) { const n = Number(b.opacity); if (!Number.isFinite(n) || n < 40 || n > 100) return res.status(400).json({ error: 'opacity must be between 40 and 100' }); setSetting('guest_upload_qr_opacity', String(Math.round(n))); }
    if ('style' in b) { if (!STYLES.includes(b.style)) return res.status(400).json({ error: 'style must be card, basic or poster' }); setSetting('guest_upload_qr_style', b.style); }
    if ('bg' in b || 'fg' in b || 'text' in b) {
      const now = look(), next = { bg: 'bg' in b ? b.bg : now.bg, fg: 'fg' in b ? b.fg : now.fg, text: 'text' in b ? b.text : now.text };
      for (const k of ['bg', 'fg', 'text']) if (!HEX.test(String(next[k]))) return res.status(400).json({ error: k + ' must be a color like #ffffff' });
      if (contrast(next.bg, next.fg) < MIN_CONTRAST) return res.status(400).json({ error: 'The code color and the panel color are too close: a phone could not read the code. Make one darker or the other lighter.' });
      setSetting('guest_upload_qr_bg', next.bg.toLowerCase()); setSetting('guest_upload_qr_fg', next.fg.toLowerCase()); setSetting('guest_upload_qr_text', next.text.toLowerCase());
    }
    if ('title' in b) setSetting('guest_upload_qr_title', cleanTitle(b.title));
    if ('target' in b) {
      if (b.target !== 'pi' && b.target !== 'album') return res.status(400).json({ error: 'target must be "pi" or "album"' });
      if (b.target === 'album' && !(albumLink && albumLink())) return res.status(400).json({ error: 'Connect a Google Photos album first.' });
      setSetting('guest_upload_target', b.target);
    }
    let hours;
    if ('hours' in b) {
      hours = Number(b.hours);
      if (!Number.isFinite(hours) || hours < 0 || hours > MAX_HOURS) return res.status(400).json({ error: 'hours must be between 0 and ' + MAX_HOURS });
    }
    if ('enabled' in b) {
      if (b.enabled) {
        token();
        setSetting('guest_upload_enabled', '1');
        if (hours === undefined) hours = 24;                                  // opening without saying for how long: one day, never forever by accident
      } else setSetting('guest_upload_enabled', '0');
    }
    if (hours !== undefined) setSetting('guest_upload_until', hours > 0 ? String(Date.now() + Math.round(hours * 3600 * 1000)) : '');
    broadcastUpdate('photos');
    res.json(state());
  });

  // A new link: the old QR code (and any copy of the old link) stops working at once.
  app.post('/api/guest-upload/new-link', (req, res) => {
    if (isSlave()) return res.status(400).json({ error: 'Photos are managed on the main screen.' });
    setSetting('guest_upload_token', crypto.randomBytes(16).toString('base64url'));
    broadcastUpdate('photos');
    res.json(state());
  });

  function pickWaiting(body) {
    const ids = Array.isArray(body && body.ids) ? body.ids.map(Number).filter(Number.isInteger) : null;
    const rows = db.prepare(`SELECT id, filename FROM photos WHERE source = 'guest' AND active = 0`).all();
    return body && body.all ? rows : rows.filter((r) => ids && ids.includes(r.id));
  }
  app.post('/api/guest-upload/approve', (req, res) => {
    const rows = pickWaiting(req.body);
    const set = db.prepare(`UPDATE photos SET active = 1 WHERE id = ?`);
    db.transaction(() => { for (const r of rows) set.run(r.id); })();
    if (rows.length) broadcastUpdate('photos');
    res.json({ approved: rows.length, ...state() });
  });
  app.post('/api/guest-upload/discard', (req, res) => {
    const rows = pickWaiting(req.body);
    const del = db.prepare(`DELETE FROM photos WHERE id = ?`);
    db.transaction(() => { for (const r of rows) del.run(r.id); })();
    for (const r of rows) { const f = path.join(UPLOAD_DIR, path.basename(r.filename)); try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {} }
    if (rows.length) broadcastUpdate('photos');
    res.json({ discarded: rows.length, ...state() });
  });

  return { isOpen, guestUrl };
};
