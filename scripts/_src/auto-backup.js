'use strict';
// Automatic backups. Once a week the main device keeps a copy of its database (events, lists, layouts, settings): the last four stay on the device itself, every extra screen fetches
// the newest one and keeps two, and a USB stick can be chosen, which also gets the photos. So a broken memory card does not take the family's calendar with it.
//   on the device   <data>/auto-backups/piazzahq-2026-12-25.db.gz          (a gzip of a consistent copy made by SQLite itself, checked before it is kept)
//   on a stick      <stick>/PiazzaHQ Backups/ the same files, and photos/ with a copy of the uploads
// Restoring is src/restore.js, the same for these and for a zip: checked, laid out next to the live data and swapped in at the next start.
// The app only says a copy is safe when it was read back and is the same: an extra screen reports the checksum of the file it has, a stick is read again after
// writing. Covered by test/api/auto-backup.test.js.
const NAME = /^piazzahq-\d{4}-\d{2}-\d{2}(-\d{4})?\.db\.gz$/;
const { checkDatabase } = require('./restore.js');
const KEEP = 4, KEEP_ON_SCREEN = 2, WEEK = 7 * 24 * 3600 * 1000, FOLDER = 'PiazzaHQ Backups';

module.exports = function registerAutoBackup({ app, db, Database, fs, path, zlib, crypto, execFile, DATA_ROOT, DB_PATH, UPLOAD_DIR, UPDATE_TMP, IS_WIN, IS_CONTAINER, IS_DEMO, isSlave, getSetting, setSetting, checkMirrorLicense, hostBase, fetchJSON, fetchBuffer, makeZip, restartPlain, dataRestore, freeMB, clock, findPlaces }) {
  const fsp = fs.promises, { pipeline } = require('stream/promises');
  const DIR = path.join(DATA_ROOT, 'auto-backups');
  const now = () => (clock ? clock() : Date.now());
  const on = () => getSetting('auto_backup') !== '0';
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const listIn = async (dir) => {
    let names = []; try { names = (await fsp.readdir(dir)).filter((n) => NAME.test(n)); } catch { return []; }
    const out = []; for (const n of names) { try { const s = await fsp.stat(path.join(dir, n)); out.push({ name: n, size: s.size, at: s.mtimeMs }); } catch { /* gone */ } }
    return out.sort((a, b) => (a.name < b.name ? 1 : -1));
  };
  const prune = async (dir, keep) => { for (const f of (await listIn(dir)).slice(keep)) { try { await fsp.unlink(path.join(dir, f.name)); } catch { /* next time */ } } };

  // Where a copy can go besides this device: USB sticks (and /backup in a container, when the owner mounted one). Only these can be chosen, never a typed path.
  let placesCache = { at: 0, list: [] };
  async function places() {
    if (findPlaces) return findPlaces();                                          // tests
    if (now() - placesCache.at < 5000) return placesCache.list;
    const list = [];
    if (IS_WIN) {
      const text = await new Promise((r) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=2" | Where-Object Size | ForEach-Object { $_.DeviceID + "|" + $_.VolumeName }'], { timeout: 15000, windowsHide: true }, (e, out) => r(e ? '' : String(out))));
      for (const l of text.split(/\r?\n/)) { const m = /^([A-Z]:)\|(.*)$/.exec(l.trim()); if (m) list.push({ path: m[1] + '\\', label: m[2] ? `${m[2]} (${m[1]})` : m[1] }); }
    } else {
      let mounts = ''; try { mounts = await fsp.readFile('/proc/mounts', 'utf8'); } catch { /* not Linux */ }
      for (const l of mounts.split('\n')) {
        const p = (l.split(' ')[1] || '').replace(/\\040/g, ' ');
        if (!/^\/(media|run\/media|mnt)\/./.test(p) && !(IS_CONTAINER && p === '/backup')) continue;
        try { await fsp.access(p, fs.constants.W_OK); list.push({ path: p, label: path.basename(p) }); } catch { /* read only */ }
      }
    }
    placesCache = { at: now(), list };
    return list;
  }
  const chosenPlace = async () => { const p = getSetting('auto_backup_place'); return p ? (await places()).find((x) => x.path === p) || null : null; };

  const sha = async (file) => { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(file)) h.update(c); return h.digest('hex'); };
  // Written under another name first and read back, so a copy with its real name is always a whole one
  async function copyChecked(a, b) {
    try { await fsp.copyFile(a, b + '.part'); if (await sha(a) !== await sha(b + '.part')) throw new Error('A file did not arrive whole.'); await fsp.rename(b + '.part', b); }
    catch (e) { try { await fsp.rm(b + '.part', { force: true }); } catch { /* the stick is gone */ } throw e; }
  }
  // copies files that are missing, another size, or changed since they were copied; never removes anything. A folder that cannot be read is an error, not an
  // empty one. (Two hours of slack: a stick may keep its times in local time, and a file copied once too often does no harm.)
  async function copyMissing(from, to) {
    let n = 0, entries = []; try { entries = await fsp.readdir(from, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
    await fsp.mkdir(to, { recursive: true });
    for (const e of entries) {
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) { n += await copyMissing(a, b); continue; }
      if (!e.isFile() || /\.part$/.test(e.name)) continue;
      let s; try { s = await fsp.stat(a); } catch (x) { if (x.code === 'ENOENT') continue; throw x; }      // deleted in the app meanwhile
      let t = null; try { t = await fsp.stat(b); } catch { /* not there yet */ }
      if (!t || t.size !== s.size || s.mtimeMs > t.mtimeMs - 2 * 3600 * 1000) { if (t && t.size === s.size && await sha(a) === await sha(b)) continue; await copyChecked(a, b); n++; }
    }
    return n;
  }

  // the photos of a stick that this device no longer has, laid out for the restore
  async function onlyMissing(from, live, to) {
    let entries = []; try { entries = await fsp.readdir(from, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const e of entries) {
      const a = path.join(from, e.name), have = path.join(live, e.name);
      if (e.isDirectory()) await onlyMissing(a, have, path.join(to, e.name));
      else if (e.isFile() && !/\.part$/.test(e.name) && !fs.existsSync(have)) { await fsp.mkdir(to, { recursive: true }); await fsp.copyFile(a, path.join(to, e.name)); }
    }
  }

  let running = null;
  const run = () => (running = running || make().finally(() => { running = null; }));
  async function make() {
    let tmp = '';
    try {
      const size = fs.statSync(DB_PATH).size, free = freeMB();
      if (free !== null && free < 200 + (size * 2.2) / 1048576) throw new Error('Not enough free space for a backup.');
      await fsp.mkdir(DIR, { recursive: true });
      for (const n of await fsp.readdir(DIR)) if (/^\.making/.test(n)) await fsp.rm(path.join(DIR, n), { force: true });
      tmp = path.join(DIR, '.making-' + crypto.randomBytes(4).toString('hex'));
      await db.backup(tmp);
      if (checkDatabase(Database, tmp)) throw new Error('The copy of the database did not pass its check.');
      const name = `piazzahq-${stamp(now())}.db.gz`, file = path.join(DIR, name);
      await pipeline(fs.createReadStream(tmp), zlib.createGzip(), fs.createWriteStream(tmp + '.gz', { mode: 0o600 }));
      await fsp.rename(tmp + '.gz', file);
      await prune(DIR, KEEP);
      setSetting('auto_backup_last', String(now()));
      setSetting('auto_backup_error', '');
    } catch (e) {
      setSetting('auto_backup_error', String(e.message || e).slice(0, 200));
      console.error('[backup] ' + (e.message || e));
      if (tmp) for (const s of ['', '.gz', '-journal', '-wal', '-shm']) { try { fs.rmSync(tmp + s, { force: true }); } catch { /* swept next time */ } }
      return { ok: false, error: String(e.message || e) };
    } finally { if (tmp) { try { fs.rmSync(tmp, { force: true }); } catch { /* swept next time */ } } }
    return { ok: true, place: await copyToPlace() };
  }
  // The newest backup and the photos to the chosen stick. '' = none chosen, 'ok', or what went wrong.
  async function copyToPlace() {
    if (!getSetting('auto_backup_place')) return '';
    let msg = 'ok';
    try {
      const p = await chosenPlace(); if (!p) throw new Error('The USB stick is not plugged in.');
      const dir = path.join(p.path, FOLDER), latest = (await listIn(DIR))[0];
      await fsp.mkdir(dir, { recursive: true });
      if (!latest) throw new Error('There is no backup to copy yet.');
      await copyChecked(path.join(DIR, latest.name), path.join(dir, latest.name));
      await prune(dir, KEEP); await copyMissing(UPLOAD_DIR, path.join(dir, 'photos'));
      setSetting('auto_backup_place_last', String(now()));
    } catch (e) { msg = /ENOSPC/.test(e.code || '') ? 'The USB stick is full.' : /EACCES|EPERM|EROFS/.test(e.code || '') ? 'The USB stick cannot be written to.' : String(e.message || e).slice(0, 200); }
    setSetting('auto_backup_place_error', msg === 'ok' ? '' : msg);
    return msg;
  }

  // ── an extra screen keeps the main device's newest backup ──
  async function fetchFromHost() {
    const base = hostBase(); if (!base) return false;
    const mine = (await listIn(DIR))[0], have = mine ? await sha(path.join(DIR, mine.name)) : '';
    const info = await fetchJSON(base + '/api/sync/backup-info?have=' + have, 8000);
    if (!info || !NAME.test(info.name || '')) return false;
    const file = path.join(DIR, info.name);
    if (mine && mine.name === info.name && have === info.sha256) return false;
    const free = freeMB(); if (free !== null && free < 200 + (info.size * 2) / 1048576) return false;
    const data = await fetchBuffer(base + '/api/sync/backup?name=' + info.name, 120000);
    if (crypto.createHash('sha256').update(data).digest('hex') !== info.sha256) throw new Error('the backup did not arrive whole');
    await fsp.mkdir(DIR, { recursive: true });
    try { await fsp.writeFile(file + '.part', data, { mode: 0o600 }); if (await sha(file + '.part') !== info.sha256) throw new Error('the backup was not saved whole'); await fsp.rename(file + '.part', file); }
    catch (e) { await fsp.rm(file + '.part', { force: true }); throw e; }
    await prune(DIR, KEEP_ON_SCREEN);
    try { await fetchJSON(base + '/api/sync/backup-info?have=' + info.sha256, 8000); } catch { /* the host hears it in an hour */ }
    return true;
  }
  const forMirror = (req, res) => { if (isSlave()) { res.status(409).json({ error: 'This device is a slave, not a host.' }); return false; } const bad = checkMirrorLicense(req); if (bad) { res.status(403).json(bad); return false; } return true; };
  app.get('/api/sync/backup-info', async (req, res) => {
    if (!forMirror(req, res)) return;
    const f = on() ? (await listIn(DIR))[0] : null; if (!f) return res.json({});
    let sha256; try { sha256 = await sha(path.join(DIR, f.name)); } catch { return res.json({}); }
    screens.set(String(req.socket.remoteAddress || ''), { at: now(), ok: String(req.query.have || '') === sha256, name: f.name });
    res.json({ name: f.name, size: f.size, sha256 });
  });
  app.get('/api/sync/backup', (req, res) => { if (!forMirror(req, res)) return; const n = String(req.query.name || ''); if (!NAME.test(n)) return res.status(400).json({ error: 'No such backup.' }); res.sendFile(n, { root: DIR, dotfiles: 'allow' }, (e) => { if (e && !res.headersSent) res.status(404).json({ error: 'No such backup.' }); }); });
  const screens = new Map();                                                     // the extra screens that asked lately, and whether the file they have is the newest one

  // ── the app ──
  async function status() {
    const here = (await listIn(DIR)).map((f) => ({ ...f, id: 'here/' + f.name })), sticks = [];
    for (const p of await places()) for (const f of await listIn(path.join(p.path, FOLDER))) sticks.push({ ...f, id: 'stick/' + f.name, place: p.path, label: p.label });
    const n = (k) => Number(getSetting(k)) || 0, asked = [...screens.values()].filter((x) => now() - x.at < 3 * 24 * 3600 * 1000), safe = asked.filter((x) => x.ok && here[0] && x.name === here[0].name).length;
    return { on: on(), mirror: isSlave(), last: n('auto_backup_last'), error: getSetting('auto_backup_error') || '', here, sticks, places: await places(), place: getSetting('auto_backup_place') || '', placeLast: n('auto_backup_place_last'), placeError: getSetting('auto_backup_place_error') || '',
      screens: safe, screensWaiting: asked.length - safe, restore: dataRestore ? dataRestore.status() : { state: 'none' } };
  }
  const guard = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { if (!res.headersSent) res.status(500).json({ error: String(e.message || e).slice(0, 200) }); } };
  const find = async (body) => {
    const m = /^(here|stick)\/(.+)$/.exec(String((body && body.id) || '')); if (!m || !NAME.test(m[2])) return null;
    const p = m[1] === 'stick' ? (await places()).find((x) => x.path === body.place) : null;
    if (m[1] === 'stick' && !p) return null;
    const file = path.join(p ? path.join(p.path, FOLDER) : DIR, m[2]);
    return fs.existsSync(file) ? { file, name: m[2], photos: p ? path.join(p.path, FOLDER, 'photos') : null } : null;
  };
  app.get('/api/backup/auto', guard(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await status()); }));
  app.put('/api/backup/auto', guard(async (req, res) => {
    const b = req.body || {};
    if (b.place !== undefined && b.place !== '' && !(await places()).some((p) => p.path === b.place)) return res.status(400).json({ error: 'That USB stick is not plugged in.' });
    if (b.on !== undefined) setSetting('auto_backup', b.on ? '1' : '0');
    if (b.place !== undefined) { setSetting('auto_backup_place', b.place); setSetting('auto_backup_place_error', ''); if (b.place) { if ((await listIn(DIR)).length) await copyToPlace(); else await run(); } }
    res.json(await status());
  }));
  app.post('/api/backup/auto/run', guard(async (req, res) => { const r = await run(); if (!r.ok) return res.status(409).json({ error: r.error }); res.json(await status()); }));
  // One backup as the zip "Restore a backup" takes: for moving to a new device from a copy an extra screen kept
  app.get('/api/backup/auto/download', guard(async (req, res) => {
    const f = await find(req.query); if (!f) return res.status(404).json({ error: 'No such backup.' });
    const root = path.join(UPDATE_TMP, 'auto-backup-' + crypto.randomBytes(4).toString('hex')), folder = f.name.replace('.db.gz', '');
    const clean = () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* swept later */ } };
    try {
      await fsp.mkdir(path.join(root, folder), { recursive: true });
      await pipeline(fs.createReadStream(f.file), zlib.createGunzip(), fs.createWriteStream(path.join(root, folder, 'calendar.db')));
      makeZip(folder + '.zip', root, folder);
    } catch (e) { clean(); throw e; }
    res.download(path.join(root, folder + '.zip'), folder + '.zip', { dotfiles: 'allow' }, clean);
  }));
  app.post('/api/backup/auto/restore', guard(async (req, res) => {
    if (isSlave()) return res.status(409).json({ error: 'Restore on your main device. Here you can download the copy.' });
    const f = await find(req.body); if (!f) return res.status(404).json({ error: 'No such backup.' });
    try {
      await dataRestore.prepare(f.name, async (dir) => {
        try { await pipeline(fs.createReadStream(f.file), zlib.createGunzip(), fs.createWriteStream(path.join(dir, 'calendar.db'), { mode: 0o600 })); }
        catch (e) { throw /^(ENOSPC|EACCES|EPERM)$/.test(e.code || '') ? e : new Error('This backup is damaged. Nothing was changed.'); }
        if (f.photos) await onlyMissing(f.photos, UPLOAD_DIR, path.join(dir, 'add'));
      });
    } catch (e) { return res.status(400).json({ error: String(e.message || e).slice(0, 200) }); }
    res.json({ ok: true, pending: true });
    setTimeout(() => restartPlain('Automatic backup checked; restarting to swap it in'), 700);
  }));

  // Every hour: is it time? A week after the last one, at night (3 to 5) unless it is already a day late or there is none yet.
  async function tick() {
    if (IS_DEMO) return;
    try {
      if (isSlave()) { await fetchFromHost(); return; }
      if (!on()) return;
      const last = Number(getSetting('auto_backup_last')) || 0, late = now() - last - WEEK, h = new Date(now()).getHours();
      if (!last || late > 24 * 3600 * 1000 || (late > -12 * 3600 * 1000 && h >= 3 && h < 5)) await run();
      else if (getSetting('auto_backup_place') && getSetting('auto_backup_place_error') && await chosenPlace()) await copyToPlace();   // the stick is back
    } catch (e) { console.error('[backup] ' + (e.message || e)); }
  }
  setTimeout(tick, 5 * 60 * 1000).unref(); setInterval(tick, 3600 * 1000).unref();
  return { run, tick, status, fetchFromHost, places };
};
