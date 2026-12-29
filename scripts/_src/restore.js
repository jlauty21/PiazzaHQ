'use strict';
// Restoring a backup, from a zip or from an automatic copy. Nothing that is live is touched while the app runs: the backup is laid out next to it, checked, and
// swapped in at the next start, before the database is opened. Every step of the swap is a rename, so a power cut leaves either the old or the new data, and the
// next start carries on where it stopped. What was live is kept in .pre-restore-backup, and goes back by itself when the app cannot start with the restored data.
//   <data>/.restore-pending/          calendar.db, uploads/ (replaces the photos), add/ (photos to add), ready.json (written last), swap.json (the swap has begun)
//   <data>/.pre-restore-backup/       what was live; the one from an earlier restore waits in .pre-restore-backup.previous until this one is known to work
//   <data>/.restore-unconfirmed.json  swapped in, but the app has not been up with it yet
//   <data>/.restore-result.json       how the last one went, for the app
// Covered by test/api/restore.test.js, which stops the swap at every single step.
const PENDING = '.restore-pending', SAFETY = '.pre-restore-backup', UNCONFIRMED = '.restore-unconfirmed.json', RESULT = '.restore-result.json', FAILED = '.restore-failed';
const DBS = ['calendar.db', 'calendar.db-wal', 'calendar.db-shm'];
const DAMAGED = 'This backup is damaged. Nothing was changed.', FOREIGN = 'This is not a Piazza HQ backup. Nothing was changed.', NOT_PLACED = 'The backup could not be put in place. Nothing was changed.';

// '' when the file is a whole Piazza HQ database, else what is wrong with it. The file must be a copy of our own: its journal mode is changed.
function checkDatabase(Database, file) {
  let db;
  try {
    db = new Database(file, { fileMustExist: true });
    db.pragma('journal_mode = DELETE');
    if (db.pragma('quick_check(1)', { simple: true }) !== 'ok') return DAMAGED;
    const have = new Set(db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((r) => r.name));
    return have.has('events') && have.has('settings') ? '' : FOREIGN;
  } catch { return DAMAGED; } finally { try { if (db) db.close(); } catch { /* closed */ } }
}

module.exports = function createRestore({ fs, path, Database, dataRoot, dbPath, uploadDir, execFileSync, isWin }) {
  const at = (n) => path.join(dataRoot, n), S = at(PENDING), O = at(SAFETY), before = O + '.previous', F = at(FAILED);
  const inS = (n) => path.join(S, n), inO = (n) => path.join(O, n), liveDb = (n) => dbPath + n.slice('calendar.db'.length), has = (p) => fs.existsSync(p);
  const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
  function writeJson(p, o) { const fd = fs.openSync(p + '.part', 'w', 0o600); try { fs.writeSync(fd, JSON.stringify(o)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(p + '.part', p); }
  const remove = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  // On Windows the process that is going away, or a virus scanner, can hold a file for a moment
  function move(from, to) {
    for (let i = 0; ; i++) {
      try { fs.renameSync(from, to); return; } catch (e) { if (!isWin || i >= 40 || !/^(EBUSY|EPERM|EACCES)$/.test(e.code || '')) throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
  const say = (ok, name, error) => { try { writeJson(at(RESULT), { ok, name: name || '', error: error || '', at: Date.now() }); } catch (e) { console.error('[restore] ' + e.message); } };

  // ── while the app runs ──
  let busy = false;
  // fill(dir) puts calendar.db, and if there are any uploads/ or add/, into dir. Throws, with nothing left behind, when the backup is no good.
  async function prepare(name, fill) {
    if (busy) throw new Error('A backup is already being restored.');
    busy = true;
    try {
      remove(S); fs.mkdirSync(S, { recursive: true });
      await fill(S);
      if (!has(inS('calendar.db'))) throw new Error(FOREIGN);
      const wrong = checkDatabase(Database, inS('calendar.db')); if (wrong) throw new Error(wrong);
      // photos on a disk of their own cannot be swapped by a rename: they are added instead
      if (has(inS('uploads')) && has(uploadDir) && fs.statSync(uploadDir).dev !== fs.statSync(S).dev) { remove(inS('add')); fs.renameSync(inS('uploads'), inS('add')); }
      if (!isWin && execFileSync) { try { execFileSync('sync', [], { timeout: 120000 }); } catch { /* the renames below still keep the order */ } }
      writeJson(inS('ready.json'), { name, at: Date.now() });
    } catch (e) { try { remove(S); } catch { /* cleared at the next start */ } throw e; } finally { busy = false; }
  }

  // ── before the database is opened ──
  // Puts what was live back, from any point of the swap. The restored data goes to .restore-failed.
  function putBack() {
    if (has(inO('calendar.db'))) { fs.mkdirSync(F, { recursive: true }); for (const n of DBS) if (has(liveDb(n))) move(liveDb(n), path.join(F, n)); move(inO('calendar.db'), dbPath); }
    for (const n of DBS.slice(1)) if (has(inO(n))) move(inO(n), liveDb(n));
    if (has(inO('uploads'))) { if (has(uploadDir)) { fs.mkdirSync(F, { recursive: true }); if (has(path.join(F, 'uploads'))) remove(uploadDir); else move(uploadDir, path.join(F, 'uploads')); } move(inO('uploads'), uploadDir); }
    remove(O);
  }
  // The safety copy of an earlier restore gets its place back. Only once nothing says that a swap or an undo is still going on: they would take it for theirs.
  const olderBack = () => { if (has(before) && !has(O)) move(before, O); };
  const undone = (name, error) => { putBack(); say(false, name, error); try { fs.rmSync(inS('swap.json'), { force: true }); } catch { /* gone */ } remove(S); remove(at(UNCONFIRMED)); olderBack(); };
  function addMissing(from, to) {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) addMissing(a, b);
      else if (e.isFile() && !has(b)) { try { fs.renameSync(a, b); } catch (x) { if (x.code !== 'EXDEV') throw x; fs.copyFileSync(a, b + '.part'); fs.renameSync(b + '.part', b); } }
    }
  }
  // Returns true when a backup was swapped in. When anything goes wrong the present data stays; it only throws when there would be no database at all.
  function applyPending() {
    try { fs.rmSync(dbPath + '.restore', { force: true }); } catch { /* left by 1.98.0-beta.2 */ }
    let info = {};
    try {
      const u = readJson(at(UNCONFIRMED));
      if (u && !has(inS('swap.json'))) {
        if (has(S) && !has(inS('ready.json'))) remove(S);                          // the clean-up was cut short
        // The app was started with the restored data and did not stay up. After a few times, what was there before comes back.
        if (!u.undo && u.tries < (isWin ? 1 : 2)) { writeJson(at(UNCONFIRMED), { ...u, tries: u.tries + 1 }); return false; }
        if (!u.undo) { remove(F); writeJson(at(UNCONFIRMED), { ...u, undo: true }); }
        undone(u.name, 'The app could not start with this backup, so what you had before was put back.');
        console.error('[restore] the app did not start with the restored data; the data from before is back');
        return false;
      }
      if (!has(S)) { olderBack(); return false; }
      info = readJson(inS('ready.json'));
      if (!info) { remove(S); olderBack(); return false; }                       // was never finished, or is done
      if ((readJson(inS('swap.json')) || {}).back) { undone(info.name, NOT_PLACED); return false; }
      if (!has(inS('swap.json'))) {
        const wrong = checkDatabase(Database, inS('calendar.db')); if (wrong) { say(false, info.name, wrong); remove(S); return false; }
        if (has(O) && fs.readdirSync(O).length) { remove(before); move(O, before); }
        remove(F); fs.mkdirSync(O, { recursive: true }); writeJson(inS('swap.json'), {});
      }
      if (has(inS('calendar.db'))) { for (const n of DBS) if (has(liveDb(n)) && !has(inO(n))) move(liveDb(n), inO(n)); move(inS('calendar.db'), dbPath); }
      if (has(inS('uploads'))) { if (has(uploadDir) && !has(inO('uploads'))) move(uploadDir, inO('uploads')); move(inS('uploads'), uploadDir); }
      if (has(inS('add'))) addMissing(inS('add'), uploadDir);
      fs.writeFileSync(inO('restored-over-at.txt'), `What was live before a backup was restored, ${new Date().toISOString()}.\nTo undo: stop the service, copy calendar.db (and uploads, if it is here) back into the data folder, delete calendar.db-wal and calendar.db-shm there, start it again.\n`);
      writeJson(at(UNCONFIRMED), { name: info.name, tries: 0 });
      try { fs.rmSync(inS('ready.json')); remove(S); } catch (e) { console.error('[restore] ' + e.message); }      // cleared at the next start
      console.log('[restore] the backup was swapped in');
      return true;
    } catch (e) {
      console.error('[restore] could not swap in the backup: ' + e.message);
      try { if (has(inS('swap.json'))) { writeJson(inS('swap.json'), { back: true }); undone(info && info.name, NOT_PLACED); } } catch (x) { console.error('[restore] ' + x.message); }
      // Opening the database now would create an empty one. Stop instead; the next start tries again.
      if (!has(dbPath) && (has(inO('calendar.db')) || has(inS('calendar.db')))) throw e;
      return false;
    }
  }
  // The app has been up with the restored data for a moment.
  function confirm() {
    const u = readJson(at(UNCONFIRMED)); if (!u) return;
    say(true, u.name); try { remove(at(UNCONFIRMED)); remove(before); } catch (e) { console.error('[restore] ' + e.message); }
    console.log('[restore] the restored data works');
  }
  const status = () => (has(at(UNCONFIRMED)) || has(inS('ready.json')) ? { state: 'pending' } : (() => { const r = readJson(at(RESULT)); return r ? { state: r.ok ? 'done' : 'failed', name: r.name, error: r.error, at: r.at } : { state: 'none' }; })());
  return { prepare, applyPending, confirm, status };
};
module.exports.checkDatabase = checkDatabase;
module.exports.names = { PENDING, SAFETY, UNCONFIRMED, RESULT, FAILED };
