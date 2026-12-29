'use strict';
// How much room is left on this device, a warning before it runs out, and one button that clears what the app itself can do without: files left over from updates and
// all but the newest previous versions. A full memory card stops the database from saving, which looks like "my changes disappear". Covered by test/api/storage.test.js.
const LOW = 1024, VERY_LOW = 300, FINE_AGAIN = 1536;                              // MB
module.exports = function registerStorage({ app, fs, path, DATA_ROOT, UPLOAD_DIR, UPDATE_TMP, ROLLING_DIR, MONTHLY_DIR, getSetting, setSetting, raiseNotification, t, statfs }) {
  const fsp = fs.promises;
  function room() { try { const s = (statfs || fs.statfsSync)(DATA_ROOT); return { free: Math.floor((s.bavail === undefined ? s.bfree : s.bavail) * s.bsize / 1048576), total: Math.floor(s.blocks * s.bsize / 1048576) }; } catch { return null; } }
  const freeMB = () => { const r = room(); return r ? r.free : null; };
  const levelOf = (free) => (free === null ? 'unknown' : free < VERY_LOW ? 'very-low' : free < LOW ? 'low' : 'ok');
  async function sizeOf(p) { let n = 0; try { const s = await fsp.lstat(p); if (!s.isDirectory()) return s.size; for (const e of await fsp.readdir(p)) n += await sizeOf(path.join(p, e)); } catch { /* gone */ } return n; }
  const mb = (b) => Math.round(b / 1048576 * 10) / 10;
  const newestFirst = async (dir) => { const out = []; try { for (const n of await fsp.readdir(dir)) out.push({ p: path.join(dir, n), at: (await fsp.stat(path.join(dir, n))).mtimeMs }); } catch { /* none */ } return out.sort((a, b) => b.at - a.at).map((x) => x.p); };
  // What "Free up space" removes: leftovers older than a day, and previous versions except the newest two (and the newest monthly one)
  async function clearable() {
    const out = [];
    for (const n of await newestFirst(UPDATE_TMP)) { try { if (Date.now() - fs.statSync(n).mtimeMs > 24 * 3600 * 1000) out.push(n); } catch { /* gone */ } }
    return out.concat((await newestFirst(ROLLING_DIR)).slice(2), (await newestFirst(MONTHLY_DIR)).slice(1));
  }
  async function report() {
    const r = room(); let clear = 0; for (const p of await clearable()) clear += await sizeOf(p);
    return { free: r ? r.free : null, total: r ? r.total : null, level: levelOf(r ? r.free : null), photos: mb(await sizeOf(UPLOAD_DIR)), backups: mb(await sizeOf(path.join(DATA_ROOT, 'auto-backups'))), clearable: mb(clear) };
  }
  app.get('/api/storage', async (req, res) => { res.set('Cache-Control', 'no-store'); if (req.query.quick) { const f = freeMB(); return res.json({ free: f, level: levelOf(f) }); } res.json(await report()); });
  app.post('/api/storage/clean', async (req, res) => {
    let freed = 0;
    for (const p of await clearable()) { const s = await sizeOf(p); try { await fsp.rm(p, { recursive: true, force: true }); freed += s; } catch { /* held open: next time */ } }
    lookAtSpace(); res.json({ ...(await report()), freed: mb(freed) });
  });
  // One notification when it gets low and one when it gets very low, not again until there was room in between
  function lookAtSpace() {
    const f = freeMB(), l = levelOf(f), told = getSetting('storage_warned') || '';
    if (f === null) return l;
    if (f > FINE_AGAIN) { if (told) setSetting('storage_warned', ''); return l; }
    if ((l === 'low' && !told) || (l === 'very-low' && told !== 'very-low')) {
      setSetting('storage_warned', l);
      raiseNotification({ kind: 'storage', key: 'storage', screen: false, title: t('Storage almost full'), body: t('{n} MB left on your Piazza HQ device. Open Settings, then Storage, to free up space.').replace('{n}', String(f)) });
    }
    return l;
  }
  setTimeout(lookAtSpace, 3 * 60 * 1000).unref(); setInterval(lookAtSpace, 6 * 3600 * 1000).unref();
  return { freeMB, level: levelOf, check: lookAtSpace, report };
};
