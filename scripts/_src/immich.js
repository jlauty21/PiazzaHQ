'use strict';
// Immich photo source (feedback #70). Immich is a self-hosted photo library (immich.app). Connect it once with the address of the Immich server and an API key
// (Immich: Account Settings > API Keys), pick an album, and the host copies that album's pictures into the library on a timer, the way the Google Photos
// album card does (src/google-album.js): new ones arrive by themselves, one taken out of the album is removed here too, nothing to tap after setup.
//
// It talks to Immich's own documented REST API with the key in the x-api-key header (read access only; nothing is ever written to Immich):
//   GET  /api/albums                          the albums (id, albumName, assetCount)                                    needs album.read
//   POST /api/search/metadata {albumIds,type} the album's pictures, paged (items + nextPage / nextCursor)               needs asset.read
//   GET  /api/albums/{id}                     fallback when the search is not offered: its `assets` list                needs album.read
//   GET  /api/assets/{id}/thumbnail?size=preview   a picture at screen size (JPEG or WebP); size=fullsize when asked  needs asset.view
// The address is where you open Immich in a browser (http://192.168.1.20:2283, or an https address). It is the owner's own server, so any host is allowed, but
// only http/https. The key is kept in the settings table under a name the settings API hides (immich_api_key), is never sent back by this API, and a new
// address can only be saved together with the key (so a changed address can never carry the old key to somewhere else).
// Fail-safe like the Google importer: if Immich cannot be read, or says the album has pictures but lists none, nothing is deleted; photos already copied stay.
// Covered by test/unit/immich.test.js and test/api/immich.test.js (a fake Immich built from the published API: test/lib/fake-immich.js).
module.exports = function registerImmich({ crypto, path, fs, fetchWithTimeout, app, db, UPLOAD_DIR, broadcastUpdate, getSetting, setSetting, isSlave, URL, forgetPlaylist }) {
  const MAX_BYTES = 20 * 1024 * 1024;
  const PER_RUN_NEW = 40;                 // pictures copied per run; a big first import carries on a minute later
  const TEST = process.env.PIAZZA_IMMICH_TEST === '1';
  const TAG = 'immich';

  // ── the address ─────────────────────────────────────────────────────────────────────────────────────
  // "192.168.1.20:2283", "http://immich.local:2283/", "https://photos.example.com/api" -> the base without a trailing slash or /api; null when it is not an address.
  function parseServerUrl(raw) {
    let s = String(raw || '').trim();
    if (!s || s.length > 300) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'http://' + s;
    let u; try { u = new URL(s); } catch { return null; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password || !u.hostname) return null;
    const p = u.pathname.replace(/\/+$/, '').replace(/\/api$/i, '');
    return u.origin + p;
  }
  const baseUrl = () => parseServerUrl(getSetting('immich_url'));
  const apiKey = () => String(getSetting('immich_api_key') || '').trim();
  const albumId = () => String(getSetting('immich_album') || '');
  const connected = () => !!(baseUrl() && apiKey());
  const approve = () => getSetting('immich_approve') === '1';
  const full = () => getSetting('immich_quality') === 'full';
  const maxPhotos = () => Math.max(1, Math.min(2000, parseInt(getSetting('immich_max'), 10) || 300));
  const count = () => db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE source = 'immich'`).get().n;
  const looksLikeId = (s) => /^[A-Za-z0-9-]{8,64}$/.test(String(s || ''));

  // ── talking to Immich ───────────────────────────────────────────────────────────────────────────────
  class ImmichError extends Error { constructor(msg, status) { super(msg); this.status = status || 0; } }
  const NEEDS = { albums: 'album.read', assets: 'asset.read', view: 'asset.view' };
  async function call(pathAndQuery, { method = 'GET', body, timeoutMs = 30000, binary = false, need } = {}) {
    const base = baseUrl(), key = apiKey();
    if (!base || !key) throw new ImmichError('Immich is not connected.');
    let res;
    try {
      res = await fetchWithTimeout(base + '/api' + pathAndQuery, {
        method, timeoutMs, timeoutMessage: 'Immich took too long to answer',
        headers: { 'x-api-key': key, 'Accept': binary ? 'image/*' : 'application/json', 'User-Agent': 'PiazzaHQ/1.0', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) { const c = e && e.cause; throw new ImmichError('Could not reach Immich at ' + base + ': ' + ((c && c.message) || (e && e.message) || e)); }
    if (res.status === 401) throw new ImmichError('Immich did not accept the API key. Make a new one in Immich (Account Settings > API Keys) and paste it here.', 401);
    if (res.status === 403) throw new ImmichError('This API key is not allowed to do that' + (need ? ' (it needs the "' + need + '" permission)' : '') + '. In Immich make a key with the album.read, asset.read and asset.view permissions.', 403);
    if (res.status === 404) throw new ImmichError('Immich answered "not found" for ' + pathAndQuery.split('?')[0] + '. Check the address (it is where you open Immich in a browser, for example http://192.168.1.20:2283) and that Immich is a recent version.', 404);
    if (res.status < 200 || res.status > 299) throw new ImmichError('Immich answered HTTP ' + res.status + '.', res.status);
    if (binary) {
      const len = Number(res.headers.get('content-length')) || 0;
      if (len > MAX_BYTES) throw new ImmichError('too large');
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new ImmichError('too large');
      return buf;
    }
    try { return await res.json(); } catch { throw new ImmichError("That address answers, but it doesn't look like Immich (it did not send the expected data). Check the address."); }
  }

  // -> [{ id, name, count }]
  async function listAlbums() {
    const r = await call('/albums', { need: NEEDS.albums, timeoutMs: 20000 });
    if (!Array.isArray(r)) throw new ImmichError("That address answers, but it doesn't look like Immich (no album list came back). Check the address.");
    return r.filter((a) => a && typeof a.id === 'string').map((a) => ({ id: a.id, name: String(a.albumName || 'Untitled album').slice(0, 120), count: Number(a.assetCount) || 0 }));
  }

  // The album's pictures, newest first: [{ id, taken }]. Asks the search first (small answers, paged), falls back to the album's own asset list.
  const isPicture = (a) => a && typeof a.id === 'string' && (!a.type || a.type === 'IMAGE') && !a.isTrashed && !a.isOffline;
  const takenMs = (a) => Date.parse(a.fileCreatedAt || a.localDateTime || a.createdAt || '') || 0;
  async function viaSearch(id) {
    const out = []; let page = 1, cursor = null;
    for (let i = 0; i < 30; i++) {
      const body = { albumIds: [id], type: 'IMAGE', size: 1000, ...(cursor ? { cursor } : { page }) };
      const r = await call('/search/metadata', { method: 'POST', body, need: NEEDS.assets, timeoutMs: 45000 });
      const a = r && r.assets;
      if (!a || !Array.isArray(a.items)) throw new ImmichError('Immich sent a list this version cannot read.', 422);
      for (const x of a.items) if (isPicture(x)) out.push({ id: x.id, taken: takenMs(x) });
      if (a.nextCursor) { cursor = String(a.nextCursor); continue; }
      if (a.nextPage && Number(a.nextPage) > page) { page = Number(a.nextPage); cursor = null; continue; }
      break;
    }
    return out;
  }
  async function viaAlbum(id) {
    const r = await call('/albums/' + encodeURIComponent(id), { need: NEEDS.albums, timeoutMs: 60000 });
    if (!r || !Array.isArray(r.assets)) throw new ImmichError("Immich would not list this album's pictures.", 422);
    return r.assets.filter(isPicture).map((x) => ({ id: x.id, taken: takenMs(x) }));
  }
  async function listPictures(id) {
    let list;
    try { list = await viaSearch(id); }
    catch (e) { if (e.status === 401 || !(e instanceof ImmichError) || e.message.startsWith('Could not reach')) throw e; list = await viaAlbum(id); }
    list.sort((a, b) => b.taken - a.taken);
    return list;
  }

  const extOf = (b) => {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif';
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
    return null;
  };
  // A picture the size of the screen (Immich's "preview", about 1440 px) or, when asked, the full-size one; if that is not a picture we can show (for example a
  // HEIC original) the preview is used instead.
  async function getPicture(id) {
    const enc = encodeURIComponent(id);
    if (full()) {
      try { const buf = await call('/assets/' + enc + '/thumbnail?size=fullsize', { binary: true, timeoutMs: 90000, need: NEEDS.view }); if (extOf(buf)) return buf; } catch (e) { if (e.status === 401) throw e; }
    }
    return call('/assets/' + enc + '/thumbnail?size=preview', { binary: true, timeoutMs: 60000, need: NEEDS.view });
  }

  // ── the album as a playlist (same idea as the Google album: "Immich: <album name>", the album's pictures plus approved guest uploads) ──
  const seconds = () => Math.max(2, Math.min(3600, parseInt(getSetting('immich_seconds'), 10) || 10));
  const playlistName = () => 'Immich: ' + (getSetting('immich_album_title') || 'album').slice(0, 60);
  const playlistRow = () => { const id = Number(getSetting('immich_playlist')) || 0; return id ? db.prepare(`SELECT * FROM playlists WHERE id = ?`).get(id) : null; };
  function ensurePlaylist() {
    let pl = playlistRow();
    if (!pl) {
      const max = db.prepare(`SELECT MAX(sort_order) AS m FROM playlists`).get().m || 0;
      const r = db.prepare(`INSERT INTO playlists (name, looping, touch, sort_order) VALUES (?,?,?,?)`).run(playlistName(), 1, 1, max + 1);
      setSetting('immich_playlist', String(r.lastInsertRowid));
      pl = db.prepare(`SELECT * FROM playlists WHERE id = ?`).get(r.lastInsertRowid);
    }
    if (!db.prepare(`SELECT 1 FROM playlist_items WHERE playlist_id = ? AND kind = 'photos' AND ref = ?`).get(pl.id, TAG)) {
      db.prepare(`DELETE FROM playlist_items WHERE playlist_id = ?`).run(pl.id);
      db.prepare(`INSERT INTO playlist_items (playlist_id, position, kind, ref, seconds) VALUES (?,?,?,?,?)`).run(pl.id, 1, 'photos', TAG, seconds());
    }
    if (!db.prepare(`SELECT 1 FROM playlist_items WHERE playlist_id = ? AND kind = 'photos' AND ref = 'guest'`).get(pl.id)) {
      const last = db.prepare(`SELECT MAX(position) AS m FROM playlist_items WHERE playlist_id = ?`).get(pl.id).m || 0;
      db.prepare(`INSERT INTO playlist_items (playlist_id, position, kind, ref, seconds) VALUES (?,?,?,?,?)`).run(pl.id, last + 1, 'photos', 'guest', seconds());
    }
    broadcastUpdate('playlists');
    return pl;
  }
  function renamePlaylist() {
    const pl = playlistRow();
    if (pl && /^Immich: /.test(pl.name) && pl.name !== playlistName()) { db.prepare(`UPDATE playlists SET name = ? WHERE id = ?`).run(playlistName(), pl.id); broadcastUpdate('playlists'); }
  }
  function dropPlaylist() {
    const pl = playlistRow();
    if (pl) {
      try { if (forgetPlaylist) forgetPlaylist(pl.id); } catch (e) { console.error('[immich] ' + e.message); }
      db.prepare(`DELETE FROM playlist_items WHERE playlist_id = ?`).run(pl.id); db.prepare(`DELETE FROM playlists WHERE id = ?`).run(pl.id);
      broadcastUpdate('playlists');
    }
    setSetting('immich_playlist', '');
  }
  function removeCopied() {
    const rows = db.prepare(`SELECT id, filename FROM photos WHERE source = 'immich'`).all();
    for (const r of rows) { try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(r.filename))); } catch { /* already gone */ } }
    db.prepare(`DELETE FROM photos WHERE source = 'immich'`).run();
    return rows.length;
  }

  // ── the sync ────────────────────────────────────────────────────────────────────────────────────────
  let syncing = false, more = false, emptyStreak = 0;
  const fail = (msg) => { setSetting('immich_last_error', String(msg).slice(0, 300)); console.error('[immich] ' + msg); return { added: 0, removed: 0, skipped: 0, error: String(msg) }; };
  async function syncImmich() {
    const out = { added: 0, removed: 0, skipped: 0 };
    if (isSlave()) return out;
    if (syncing) return { ...out, error: 'A sync is already running.' };
    const id = albumId(); if (!connected() || !id) return out;
    syncing = true;
    try {
      let album;
      try { album = (await listAlbums()).find((a) => a.id === id); } catch (e) { return fail(e.message); }
      if (!album) return fail('This album is no longer in Immich (it may have been deleted or renamed). Pick the album again. Photos already copied stay.');
      setSetting('immich_album_title', album.name);
      try { renamePlaylist(); } catch { /* cosmetic */ }
      let pics;
      try { pics = await listPictures(id); } catch (e) { return fail(e.message); }
      // Immich says there are pictures but none were listed: a failed read, not an emptied album. Nothing is removed.
      if (!pics.length && album.count > 0) return fail("Immich lists this album as having pictures, but they could not be read. Photos already copied stay.");
      // An album that suddenly reads as EMPTY while photos are already copied has to read empty twice in a row before anything is removed.
      if (!pics.length && count() > 0 && ++emptyStreak < 2) { setSetting('immich_last_sync', new Date().toISOString()); setSetting('immich_last_error', ''); return out; }
      if (pics.length) emptyStreak = 0;
      const wanted = pics.slice(0, maxPhotos());
      const want = new Set(wanted.map((p) => p.id));
      for (const row of db.prepare(`SELECT id, filename, ext_guid FROM photos WHERE source = 'immich'`).all()) {
        if (want.has(row.ext_guid)) continue;
        try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(row.filename))); } catch { /* already gone */ }
        db.prepare(`DELETE FROM photos WHERE id = ?`).run(row.id); out.removed++;
      }
      const have = new Set(db.prepare(`SELECT ext_guid FROM photos WHERE source = 'immich'`).all().map((r) => r.ext_guid));
      const todo = wanted.filter((p) => !have.has(p.id));
      const batch = todo.slice(0, PER_RUN_NEW);
      const wait = approve();
      let firstError = '';
      for (const p of batch) {
        try {
          const buf = await getPicture(p.id);
          const ext = extOf(buf);
          if (!ext) { out.skipped++; continue; }
          const safe = crypto.createHash('sha1').update(p.id).digest('hex').slice(0, 32);
          const filename = `immich_${safe}.${ext}`;
          fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
          const maxOrder = db.prepare(`SELECT MAX(sort_order) AS m FROM photos`).get().m || 0;
          db.prepare(`INSERT INTO photos (filename, label, tags, sort_order, active, source, ext_guid) VALUES (?, '', ?, ?, ?, 'immich', ?)`).run(filename, TAG, maxOrder + 1, wait ? 0 : 1, p.id);
          out.added++;
        } catch (e) { out.skipped++; if (!firstError && e && (e.status === 401 || e.status === 403)) firstError = e.message; }
      }
      more = todo.length > batch.length;
      setSetting('immich_last_sync', new Date().toISOString());
      setSetting('immich_last_error', firstError);          // a key that may list albums but not view pictures is told here
      if (out.added || out.removed) broadcastUpdate('photos');
      if (out.added || out.removed || out.skipped) console.log(`[immich] sync: +${out.added} -${out.removed} (${out.skipped} skipped)${more ? ', more to copy' : ''}`);
      if (firstError) out.error = firstError;
      return out;
    } catch (e) { return fail(e && e.message || e); }
    finally { syncing = false; if (more) { more = false; setTimeout(() => { syncImmich().catch(() => {}); }, TEST ? 300 : 60 * 1000); } }
  }

  // Every 10 minutes by default; never faster than every 5.
  const intervalMs = () => Math.max(5, parseInt(getSetting('immich_sync_minutes'), 10) || 10) * 60 * 1000;
  (function schedule() { const t = setTimeout(() => { (async () => { try { if (connected() && albumId()) await syncImmich(); } catch { /* logged inside */ } })().finally(schedule); }, intervalMs()); if (t.unref) t.unref(); })();
  const first = setTimeout(() => { try { if (connected() && albumId()) { if (playlistRow()) ensurePlaylist(); syncImmich().catch(() => {}); } } catch { /* ignore */ } }, 9000);
  if (first.unref) first.unref();

  // ── routes (behind the app sign-in; changes are refused through the remote tunnel, see remoteBlockedPath) ──
  const state = () => ({
    url: getSetting('immich_url') || '', connected: connected(), key_set: !!apiKey(),
    album_id: albumId(), title: getSetting('immich_album_title') || '',
    last_sync: getSetting('immich_last_sync') || '', last_error: getSetting('immich_last_error') || '',
    count: count(), syncing, approve: approve(), full: full(),
    playlist_id: (playlistRow() || {}).id || null, seconds: seconds(),
    waiting: db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE source = 'immich' AND active = 0`).get().n,
  });
  const hostOnly = (res) => res.status(400).json({ error: 'Photos are managed on the main screen.' });
  app.get('/api/immich', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(state()); });
  app.get('/api/immich/albums', async (req, res) => {
    if (!connected()) return res.status(400).json({ error: 'Connect Immich first.' });
    try { res.json({ albums: await listAlbums() }); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.put('/api/immich', async (req, res) => {
    if (isSlave()) return hostOnly(res);
    const b = req.body || {};
    // Connecting: the address and the key travel together, and Immich must accept them before anything is saved.
    if (b.url !== undefined || b.key !== undefined) {
      const url = parseServerUrl(b.url), key = String(b.key || '').trim();
      if (!url) return res.status(400).json({ error: 'Type the address of your Immich server, for example http://192.168.1.20:2283' });
      if (!key || key.length > 300 || /\s/.test(key)) return res.status(400).json({ error: 'Paste an API key from Immich (Account Settings > API Keys).' });
      const prevUrl = getSetting('immich_url'), prevKey = getSetting('immich_api_key');
      setSetting('immich_url', url); setSetting('immich_api_key', key);
      let albums;
      try { albums = await listAlbums(); }
      catch (e) { setSetting('immich_url', prevUrl || ''); setSetting('immich_api_key', prevKey || ''); return res.status(400).json({ error: e.message }); }
      if (prevUrl !== url) { setSetting('immich_album', ''); setSetting('immich_album_title', ''); }
      setSetting('immich_last_error', '');
      broadcastUpdate('settings');
      return res.json({ ok: true, albums, ...state() });
    }
    if (b.album_id !== undefined) {
      if (!connected()) return res.status(400).json({ error: 'Connect Immich first.' });
      const id = String(b.album_id || '');
      if (!looksLikeId(id)) return res.status(400).json({ error: 'Pick an album.' });
      let albums; try { albums = await listAlbums(); } catch (e) { return res.status(400).json({ error: e.message }); }
      const album = albums.find((a) => a.id === id);
      if (!album) return res.status(400).json({ error: 'That album is not in Immich any more.' });
      if (id !== albumId()) { removeCopied(); try { dropPlaylist(); } catch { /* none */ } broadcastUpdate('photos'); }
      setSetting('immich_album', id); setSetting('immich_album_title', album.name); setSetting('immich_last_error', ''); setSetting('immich_last_sync', '');
      try { ensurePlaylist(); } catch (e) { console.error('[immich] ' + e.message); }
      syncImmich().catch(() => {});
    }
    if ('approve' in b) setSetting('immich_approve', b.approve ? '1' : '0');
    if ('full' in b) setSetting('immich_quality', b.full ? 'full' : 'preview');
    if ('seconds' in b) {
      const n = Number(b.seconds);
      if (!Number.isFinite(n) || n < 2 || n > 3600) return res.status(400).json({ error: 'Seconds per photo must be between 2 and 3600.' });
      setSetting('immich_seconds', String(Math.round(n)));
      const pl = playlistRow(); if (pl) { db.prepare(`UPDATE playlist_items SET seconds = ? WHERE playlist_id = ? AND kind = 'photos' AND (ref = ? OR ref = 'guest')`).run(Math.round(n), pl.id, TAG); broadcastUpdate('playlists'); }
    }
    broadcastUpdate('settings');
    res.json({ ok: true, ...state() });
  });
  app.post('/api/immich/sync', async (req, res) => {
    if (!connected() || !albumId()) return res.status(400).json({ error: 'No album connected.' });
    const r = await syncImmich();
    res.json({ ok: !r.error, ...r, ...state() });
  });
  app.post('/api/immich/playlist', (req, res) => {
    if (isSlave()) return hostOnly(res);
    if (!connected() || !albumId()) return res.status(400).json({ error: 'Connect an album first.' });
    const pl = ensurePlaylist();
    res.json({ playlist_id: pl.id, name: pl.name, count: count() });
  });
  app.post('/api/immich/approve', (req, res) => {
    const rows = db.prepare(`SELECT id FROM photos WHERE source = 'immich' AND active = 0`).all();
    const set = db.prepare(`UPDATE photos SET active = 1 WHERE id = ?`);
    db.transaction(() => { for (const r of rows) set.run(r.id); })();
    if (rows.length) broadcastUpdate('photos');
    res.json({ approved: rows.length, ...state() });
  });
  // Disconnect: forget the address, the key and the album, and remove the photos copied from it (the owner's own uploads are never touched).
  app.delete('/api/immich', (req, res) => {
    const removed = removeCopied();
    try { dropPlaylist(); } catch (e) { console.error('[immich] ' + e.message); }
    for (const k of ['immich_url', 'immich_api_key', 'immich_album', 'immich_album_title', 'immich_last_sync', 'immich_last_error']) setSetting(k, '');
    broadcastUpdate('photos'); broadcastUpdate('settings');
    res.json({ ok: true, removed });
  });

  return { parseServerUrl, listAlbums, listPictures, syncImmich };
};
