'use strict';
// Google Photos shared-album import (EXPERIMENTAL). Paste the share link of a Google Photos album once; the host re-reads the album's public web page on a
// timer and copies new photos into the library (source 'galbum', tagged 'google-album'), the way the iCloud shared-album card does. Nothing to tap after that.
//
// This does NOT use Google's Photos API (Google closed reading albums through it in 2025). It reads the same public page a browser shows for a link-shared album,
// so it is unofficial and could stop working whenever Google changes that page. It is built to fail SAFE:
//   * if the page cannot be read or no longer looks as expected, nothing is deleted and the card says what went wrong (photos already copied stay);
//   * only Google's own hosts are contacted (the share link's host and *.googleusercontent.com for the pictures); a pasted link anywhere else is refused;
//   * a photo removed from the album is removed here too (that is also how the owner takes down something a guest added);
//   * only real pictures are kept (first bytes checked), at most 20 MB each, resized by Google to fit 2160 px.
// The page carries one "AF_initDataCallback({ key:'ds:1', data:[...] })" script: data[1] is the list of pictures, each [id, [address, width, height, ...], editedMs,
// ..., addedMs at index 5]; data[3][1] is the album's name; data[2] is a "more pages" marker (empty for small albums). Only the first page is read: when Google says
// there is more, the card says so. The parser was checked against Google's real page (the public sample album its fetcher library ships for that purpose) and its
// ds:1 block is kept as test/fixtures/google-album-sample.html. dev-tools/google-album-live-check.js re-checks the live page.
// Covered by test/unit/google-album.test.js and test/api/google-album.test.js. PIAZZA_GALBUM_TEST=1 lets tests use a fake Google on 127.0.0.1 (never set for real).
module.exports = function registerGoogleAlbum({ crypto, path, fs, fetchWithTimeout, app, db, UPLOAD_DIR, broadcastUpdate, getSetting, setSetting, isSlave, URL, forgetPlaylist }) {
  const MAX_BYTES = 20 * 1024 * 1024;
  const PER_RUN_NEW = 60;                 // pictures copied per run; a big first import carries on a minute later
  const TEST = process.env.PIAZZA_GALBUM_TEST === '1';

  // ── links and hosts ─────────────────────────────────────────────────────────────────────────────────
  const isTestHost = (u) => TEST && /^(127\.0\.0\.1|localhost)$/.test(u.hostname);
  // The share link as people paste it: photos.app.goo.gl/<code>, photos.google.com/share/<id>?key=…, photos.google.com/u/1/share/…, the old goo.gl/photos/<code>.
  function parseAlbumLink(raw) {
    const s = String(raw || '').trim();
    if (!s || s.length > 600) return null;
    let u; try { u = new URL(s); } catch { return null; }
    if (isTestHost(u)) return u.href;
    if (u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase();
    if (h === 'photos.app.goo.gl' && /^\/[A-Za-z0-9_-]{6,}/.test(u.pathname + (u.search || ''))) return u.href;
    if (h === 'photos.app.goo.gl' && u.searchParams.get('link')) return u.href;          // the "dynamic link" form: ?link=https://photos.google.com/share/…
    if (h === 'photos.google.com' && /\/share\/[A-Za-z0-9_-]{10,}/.test(u.pathname)) return u.href;
    if (h === 'goo.gl' && /^\/photos\/[A-Za-z0-9_-]{4,}/.test(u.pathname)) return u.href;
    return null;
  }
  const hostIsGoogle = (u) => /(^|\.)google\.com$|(^|\.)goo\.gl$/i.test(u.hostname) || isTestHost(u);
  const imageHostOk = (addr) => { try { const u = new URL(addr); return (u.protocol === 'https:' && /(^|\.)googleusercontent\.com$/i.test(u.hostname)) || isTestHost(u); } catch { return false; } };

  // ── reading the page ────────────────────────────────────────────────────────────────────────────────
  // The JSON array after "data:" in the biggest AF_initDataCallback block (string-aware bracket matching; no eval).
  function dataArrayOf(html) {
    const blocks = []; const re = /AF_initDataCallback\((\{[\s\S]*?)\);<\/script>/g; let m;
    while ((m = re.exec(html))) blocks.push(m[1]);
    blocks.sort((a, b) => b.length - a.length);
    for (const b of blocks) {
      const at = b.search(/\bdata\s*:\s*\[/); if (at < 0) continue;
      let i = b.indexOf('[', at), depth = 0, inStr = false, esc = false; const start = i;
      for (; i < b.length; i++) {
        const c = b[i];
        if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true; else if (c === '[') depth++; else if (c === ']') { depth--; if (depth === 0) { i++; break; } }
      }
      try { const d = JSON.parse(b.slice(start, i)); if (Array.isArray(d)) return d; } catch { /* try the next block */ }
    }
    return null;
  }
  // -> { ok:false, reason } when the page is not an album we can read, else { ok:true, title, more, photos:[{uid,url,width,height,added}] } (newest first)
  function parseAlbumPage(html) {
    const d = dataArrayOf(String(html || ''));
    if (!d || !Array.isArray(d[1])) return { ok: false, reason: 'shape' };
    const photos = [];
    for (const e of d[1]) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !Array.isArray(e[1])) continue;
      const [url, width, height] = e[1];
      if (typeof url !== 'string' || !imageHostOk(url)) continue;
      photos.push({ uid: e[0], url, width: Number(width) || 0, height: Number(height) || 0, added: Number(e[5]) || Number(e[2]) || 0 });
    }
    if (d[1].length && !photos.length) return { ok: false, reason: 'shape' };            // pictures are listed but none readable: the layout changed
    photos.sort((a, b) => b.added - a.added);
    const title = Array.isArray(d[3]) && typeof d[3][1] === 'string' ? d[3][1].trim().slice(0, 120) : '';
    return { ok: true, title, more: typeof d[2] === 'string' && d[2].length > 0, photos };
  }

  const extOf = (b) => {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif';
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
    return null;
  };
  const approve = () => getSetting('gphotos_album_approve') === '1';       // default off: the owner's own album goes straight in, like the iCloud one
  const link = () => parseAlbumLink(getSetting('gphotos_album_url'));
  const maxPhotos = () => Math.max(1, Math.min(2000, parseInt(getSetting('gphotos_album_max'), 10) || 300));
  const maxPx = () => Math.max(640, Math.min(4096, parseInt(getSetting('gphotos_album_max_px'), 10) || 2160));
  const count = () => db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE source = 'galbum'`).get().n;

  async function getPage(url) {
    let res;
    try { res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux armv7l) PiazzaHQ/1.0', 'Accept-Language': 'en', 'Accept': 'text/html' }, timeoutMs: 25000, timeoutMessage: 'Google took too long to answer' }); }
    catch (e) { const c = e && e.cause; throw new Error('Could not reach Google Photos: ' + ((c && c.message) || (e && e.message) || e)); }
    let finalUrl; try { finalUrl = new URL(res.url || url); } catch { finalUrl = new URL(url); }
    if (!hostIsGoogle(finalUrl)) throw new Error('The link went somewhere that is not Google Photos.');
    if (/(^|\.)accounts\.google\.com$/i.test(finalUrl.hostname)) return { signIn: true, html: '' };
    if (res.status === 404) throw new Error('Google says this album link does not exist (it may have been deleted or the link turned off).');
    if (res.status !== 200) throw new Error('Google answered HTTP ' + res.status + '.');
    return { signIn: false, html: await res.text() };
  }
  async function getImage(addr, px) {
    if (!imageHostOk(addr)) throw new Error('not a Google picture address');
    const u = TEST && isTestHost(new URL(addr)) ? addr : `${addr}=w${px}-h${px}`;
    const res = await fetchWithTimeout(u, { headers: { 'User-Agent': 'PiazzaHQ/1.0' }, timeoutMs: 45000, timeoutMessage: 'timeout' });
    if (res.status !== 200) throw new Error('HTTP ' + res.status);
    const len = Number(res.headers.get('content-length')) || 0;
    if (len > MAX_BYTES) throw new Error('too large');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('too large');
    return buf;
  }

  // ── the album as a playlist ───────────────────────────────────────────────────
  // The album is shown like any other presentation: an automatic playlist ("Google Photos: <album name>") with one item, the photos tagged google-album, so it
  // appears in the Presentations picker and the album card can start it on a screen with one tap. It shows everything in the album, including photos still
  // waiting for the owner's OK (that switch only decides what joins the general slideshow), plus the guests' own uploads once approved (a second item, tag "guest"). Made when the album is connected (or on the first Start), renamed to
  // the album's name, removed with the album. A playlist the owner deleted is simply made again.
  const seconds = () => Math.max(2, Math.min(3600, parseInt(getSetting('gphotos_album_seconds'), 10) || 10));
  const playlistName = () => 'Google Photos: ' + (getSetting('gphotos_album_title') || 'shared album').slice(0, 60);
  const playlistRow = () => { const id = Number(getSetting('gphotos_album_playlist')) || 0; return id ? db.prepare(`SELECT * FROM playlists WHERE id = ?`).get(id) : null; };
  function ensurePlaylist() {
    let pl = playlistRow();
    if (!pl) {
      const max = db.prepare(`SELECT MAX(sort_order) AS m FROM playlists`).get().m || 0;
      const r = db.prepare(`INSERT INTO playlists (name, looping, touch, sort_order) VALUES (?,?,?,?)`).run(playlistName(), 1, 1, max + 1);
      setSetting('gphotos_album_playlist', String(r.lastInsertRowid));
      pl = db.prepare(`SELECT * FROM playlists WHERE id = ?`).get(r.lastInsertRowid);
    }
    if (!db.prepare(`SELECT 1 FROM playlist_items WHERE playlist_id = ? AND kind = 'photos' AND ref = 'google-album'`).get(pl.id)) {
      db.prepare(`DELETE FROM playlist_items WHERE playlist_id = ?`).run(pl.id);
      db.prepare(`INSERT INTO playlist_items (playlist_id, position, kind, ref, seconds) VALUES (?,?,?,?,?)`).run(pl.id, 1, 'photos', 'google-album', seconds());
    }
    // Photos guests add through the QR code on the screen (tagged "guest", approved ones only) are part of the same show, so what they send shows up on the wall.
    if (!db.prepare(`SELECT 1 FROM playlist_items WHERE playlist_id = ? AND kind = 'photos' AND ref = 'guest'`).get(pl.id)) {
      const last = db.prepare(`SELECT MAX(position) AS m FROM playlist_items WHERE playlist_id = ?`).get(pl.id).m || 0;
      db.prepare(`INSERT INTO playlist_items (playlist_id, position, kind, ref, seconds) VALUES (?,?,?,?,?)`).run(pl.id, last + 1, 'photos', 'guest', seconds());
    }
    broadcastUpdate('playlists');
    return pl;
  }
  function renamePlaylist() {   // follows the album's name, unless the owner gave the playlist a name of their own
    const pl = playlistRow();
    if (pl && /^Google Photos: /.test(pl.name) && pl.name !== playlistName()) { db.prepare(`UPDATE playlists SET name = ? WHERE id = ?`).run(playlistName(), pl.id); broadcastUpdate('playlists'); }
  }
  function dropPlaylist() {
    const pl = playlistRow();
    if (pl) {
      try { if (forgetPlaylist) forgetPlaylist(pl.id); } catch (e) { console.error('[google-album] ' + e.message); }
      db.prepare(`DELETE FROM playlist_items WHERE playlist_id = ?`).run(pl.id); db.prepare(`DELETE FROM playlists WHERE id = ?`).run(pl.id);
      broadcastUpdate('playlists');
    }
    setSetting('gphotos_album_playlist', '');
  }

  // ── the sync ────────────────────────────────────────────────────────────────────────────────────────
  let syncing = false, more = false, emptyStreak = 0;
  const fail = (msg) => { setSetting('gphotos_album_last_error', String(msg).slice(0, 300)); console.error('[google-album] ' + msg); return { added: 0, removed: 0, skipped: 0, error: String(msg) }; };
  async function syncGoogleAlbum() {
    const out = { added: 0, removed: 0, skipped: 0 };
    if (isSlave()) return out;
    if (syncing) return { ...out, error: 'A sync is already running.' };
    const url = link(); if (!url) return out;
    syncing = true;
    try {
      let page;
      try { page = await getPage(url); } catch (e) { return fail(e.message); }
      if (page.signIn) return fail('Google asks for a sign-in, so this link is not shared with "anyone with the link". In Google Photos open the album, tap Share and create a link.');
      const parsed = parseAlbumPage(page.html);
      // Nothing is deleted unless the page was read properly: a changed page must never empty the library.
      if (!parsed.ok) return fail("Couldn't read this album. Google may have changed how shared albums are shown, or the link is not an album. Photos already copied stay.");
      setSetting('gphotos_album_title', parsed.title);
      try { renamePlaylist(); } catch { /* cosmetic */ }
      setSetting('gphotos_album_more', parsed.more ? '1' : '');
      // An album that suddenly reads as EMPTY while photos are already copied is more likely a glitch than a real emptying: it has to read empty twice in a row
      // (two syncs) before anything is removed.
      if (!parsed.photos.length && count() > 0 && ++emptyStreak < 2) { setSetting('gphotos_album_last_sync', new Date().toISOString()); setSetting('gphotos_album_last_error', ''); return out; }
      if (parsed.photos.length) emptyStreak = 0;
      const wanted = parsed.photos.slice(0, maxPhotos());
      const want = new Set(wanted.map((p) => p.uid));

      for (const row of db.prepare(`SELECT id, filename, ext_guid FROM photos WHERE source = 'galbum'`).all()) {
        if (want.has(row.ext_guid)) continue;
        try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(row.filename))); } catch { /* already gone */ }
        db.prepare(`DELETE FROM photos WHERE id = ?`).run(row.id); out.removed++;
      }
      const have = new Set(db.prepare(`SELECT ext_guid FROM photos WHERE source = 'galbum'`).all().map((r) => r.ext_guid));
      const todo = wanted.filter((p) => !have.has(p.uid));
      const batch = todo.slice(0, PER_RUN_NEW);
      const px = maxPx(), wait = approve();
      for (const p of batch) {
        try {
          const buf = await getImage(p.url, px);
          const ext = extOf(buf);
          if (!ext) { out.skipped++; continue; }
          const safe = crypto.createHash('sha1').update(p.uid).digest('hex').slice(0, 32);
          const filename = `galbum_${safe}.${ext}`;
          fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
          const maxOrder = db.prepare(`SELECT MAX(sort_order) AS m FROM photos`).get().m || 0;
          db.prepare(`INSERT INTO photos (filename, label, tags, sort_order, active, source, ext_guid) VALUES (?, '', 'google-album', ?, ?, 'galbum', ?)`).run(filename, maxOrder + 1, wait ? 0 : 1, p.uid);
          out.added++;
        } catch { out.skipped++; }
      }
      more = todo.length > batch.length;
      setSetting('gphotos_album_last_sync', new Date().toISOString());
      setSetting('gphotos_album_last_error', '');
      if (out.added || out.removed) broadcastUpdate('photos');
      if (out.added || out.removed || out.skipped) console.log(`[google-album] sync: +${out.added} -${out.removed} (${out.skipped} skipped)${more ? ', more to copy' : ''}`);
      return out;
    } catch (e) { return fail(e && e.message || e); }
    finally { syncing = false; if (more) { more = false; setTimeout(() => { syncGoogleAlbum().catch(() => {}); }, TEST ? 300 : 60 * 1000); } }
  }

  // Every 10 minutes by default (guests add photos while a party is on); never faster than every 5.
  const intervalMs = () => Math.max(5, parseInt(getSetting('gphotos_album_sync_minutes'), 10) || 10) * 60 * 1000;
  (function schedule() { const t = setTimeout(() => { (async () => { try { if (link()) await syncGoogleAlbum(); } catch { /* logged inside */ } })().finally(schedule); }, intervalMs()); if (t.unref) t.unref(); })();
  const first = setTimeout(() => { try { if (link()) { if (playlistRow()) ensurePlaylist(); syncGoogleAlbum().catch(() => {}); } } catch { /* ignore */ } }, 7000);   // (an album playlist made by an older version gains the guests' item here) if (first.unref) first.unref();

  // ── routes (behind the app sign-in) ─────────────────────────────────────────────────────────────────
  const state = () => ({
    url: getSetting('gphotos_album_url') || '', connected: !!link(), title: getSetting('gphotos_album_title') || '',
    last_sync: getSetting('gphotos_album_last_sync') || '', last_error: getSetting('gphotos_album_last_error') || '',
    count: count(), syncing, more_pages: getSetting('gphotos_album_more') === '1', approve: approve(),
    playlist_id: (playlistRow() || {}).id || null, seconds: seconds(),
    waiting: db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE source = 'galbum' AND active = 0`).get().n,
  });
  app.get('/api/google-album', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(state()); });
  app.put('/api/google-album', (req, res) => {
    if (isSlave()) return res.status(400).json({ error: 'Photos are managed on the main screen.' });
    const b = req.body || {};
    if ('approve' in b) setSetting('gphotos_album_approve', b.approve ? '1' : '0');
    if (b.url !== undefined) {
      const raw = String(b.url || '').trim();
      if (!raw) return res.status(400).json({ error: 'Paste the album link from Google Photos.' });
      const ok = parseAlbumLink(raw);
      if (!ok) return res.status(400).json({ error: "That doesn't look like a Google Photos album link. In Google Photos open the album, tap Share, then Create link, and paste it here (it starts with photos.app.goo.gl)." });
      if (ok !== getSetting('gphotos_album_url')) { setSetting('gphotos_album_url', ok); setSetting('gphotos_album_title', ''); setSetting('gphotos_album_more', ''); }
      setSetting('gphotos_album_last_error', '');
      try { ensurePlaylist(); } catch (e) { console.error('[google-album] ' + e.message); }
      syncGoogleAlbum().catch(() => {});
    }
    if ('seconds' in b) {
      const n = Number(b.seconds);
      if (!Number.isFinite(n) || n < 2 || n > 3600) return res.status(400).json({ error: 'Seconds per photo must be between 2 and 3600.' });
      setSetting('gphotos_album_seconds', String(Math.round(n)));
      const pl = playlistRow(); if (pl) { db.prepare(`UPDATE playlist_items SET seconds = ? WHERE playlist_id = ? AND kind = 'photos' AND (ref = 'google-album' OR ref = 'guest')`).run(Math.round(n), pl.id); broadcastUpdate('playlists'); }
    }
    broadcastUpdate('settings');
    res.json({ ok: true, ...state() });
  });
  app.post('/api/google-album/sync', async (req, res) => {
    if (!link()) return res.status(400).json({ error: 'No album connected.' });
    const r = await syncGoogleAlbum();
    res.json({ ok: !r.error, ...r, ...state() });
  });
  // The playlist of the album (made if it is missing): what the card's Start button runs on a screen.
  app.post('/api/google-album/playlist', (req, res) => {
    if (isSlave()) return res.status(400).json({ error: 'Photos are managed on the main screen.' });
    if (!link()) return res.status(400).json({ error: 'Connect an album first.' });
    const pl = ensurePlaylist();
    res.json({ playlist_id: pl.id, name: pl.name, count: count() });
  });
  app.post('/api/google-album/approve', (req, res) => {
    const rows = db.prepare(`SELECT id FROM photos WHERE source = 'galbum' AND active = 0`).all();
    const set = db.prepare(`UPDATE photos SET active = 1 WHERE id = ?`);
    db.transaction(() => { for (const r of rows) set.run(r.id); })();
    if (rows.length) broadcastUpdate('photos');
    res.json({ approved: rows.length, ...state() });
  });
  // Disconnect: forget the link and remove the photos it copied (the owner's own uploads are never touched).
  app.delete('/api/google-album', (req, res) => {
    const rows = db.prepare(`SELECT id, filename FROM photos WHERE source = 'galbum'`).all();
    for (const r of rows) { try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(r.filename))); } catch { /* already gone */ } }
    db.prepare(`DELETE FROM photos WHERE source = 'galbum'`).run();
    try { dropPlaylist(); } catch (e) { console.error('[google-album] ' + e.message); }
    for (const k of ['gphotos_album_url', 'gphotos_album_title', 'gphotos_album_more', 'gphotos_album_last_sync', 'gphotos_album_last_error']) setSetting(k, '');
    broadcastUpdate('photos'); broadcastUpdate('settings');
    res.json({ ok: true, removed: rows.length });
  });

  return { parseAlbumPage, parseAlbumLink, syncGoogleAlbum, albumLink: () => (link() ? getSetting('gphotos_album_url') : '') };
};
