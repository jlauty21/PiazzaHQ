'use strict';
// Undo for deletes. A client that wants it adds ?undo=1 to the DELETE; the reply then carries { undo: '<token>' }, and POST /api/undo/<token> puts everything
// back with the ids it had. It works from one table (WHAT below) in front of the normal routes: just before a delete the rows it will take away are read, and a
// file that goes with them is set aside. Kept in memory for KEEP_MS, so a restart or two minutes end it. A second screen forwards both calls to the host, so
// this only ever runs there. Not covered on purpose: a to-do item of a linked list (Todoist / Google Tasks deletes the original too).
const KEEP_MS = 2 * 60 * 1000;
const rowsOf = (table, column) => ({ table, column });
const WHAT = {
  events: { rows: [rowsOf('events', 'id'), rowsOf('events', 'repeat_parent')], beside: ['event_plans', 'event_packed'], topics: ['events'], clear: { events: ['caldav_url', 'caldav_pushed_at', 'caldav_push_error', 'google_event_id', 'google_pushed_at', 'google_push_error'] } },
  reminders: { rows: [rowsOf('reminders', 'id')], topics: ['reminders'], file: (r) => r.icon_image },
  'favorite-cards': { rows: [rowsOf('favorite_cards', 'id')], topics: ['favorites'] },
  messages: { rows: [rowsOf('messages', 'id')], topics: ['messages'] },
  'saved-layouts': { rows: [rowsOf('saved_layouts', 'id')], topics: [] },
  'todo-lists': { rows: [rowsOf('todo_lists', 'id'), rowsOf('todo_items', 'list_id')], topics: ['todos'] },
  'todo-items': { rows: [rowsOf('todo_items', 'id')], topics: ['todos'], skip: (r) => !!r.remote_id },
  'shopping-lists': { rows: [rowsOf('shopping_lists', 'id'), rowsOf('shopping_items', 'list_id')], topics: ['shopping'] },
  'shopping-items': { rows: [rowsOf('shopping_items', 'id')], topics: ['shopping'] },
  kids: { rows: [rowsOf('kids', 'id'), rowsOf('chore_instances', 'kid_id'), rowsOf('allowance_ledger', 'kid_id'), rowsOf('stickers', 'kid_id'), rowsOf('sticker_redemptions', 'kid_id')], topics: ['chores'] },
  chores: { rows: [rowsOf('chores', 'id'), rowsOf('chore_instances', 'chore_id')], topics: ['chores'] },
  rewards: { rows: [rowsOf('rewards', 'id')], topics: ['chores'] },
  recipes: { rows: [rowsOf('recipes', 'id'), rowsOf('recipe_ingredients', 'recipe_id'), rowsOf('recipe_steps', 'recipe_id')], topics: ['recipes'], file: (r) => r.photo, planned: true },
  photos: { rows: [rowsOf('photos', 'id')], topics: ['photos'], file: (r) => r.filename },
};

module.exports = function registerUndo({ app, db, path, fs, crypto, UPLOAD_DIR, broadcastUpdate, eventRestored }) {
  const kept = new Map();                                              // token -> { spec, rows: [{ table, row }], file: { name, aside }, planned: meals that used the recipe, timer }
  const asideDir = path.join(UPLOAD_DIR, '.undo');
  try { fs.rmSync(asideDir, { recursive: true, force: true }); } catch { /* left from before a restart; tried again next time */ }

  function drop(token) {
    const k = kept.get(token);
    if (!k) return;
    clearTimeout(k.timer); kept.delete(token);
    if (k.file) { try { fs.unlinkSync(k.file.aside); } catch { /* already moved back */ } }
  }
  function setAside(name) {
    if (!name || path.basename(name) !== name) return null;            // only a plain file name in the uploads folder
    const from = path.join(UPLOAD_DIR, name), aside = path.join(asideDir, crypto.randomBytes(8).toString('hex'));
    if (!fs.existsSync(from)) return null;
    fs.mkdirSync(asideDir, { recursive: true });
    try { fs.linkSync(from, aside); } catch { fs.copyFileSync(from, aside); }      // a second name for the same file costs nothing; some disks cannot do it
    return { name, aside };
  }

  app.delete('/api/:kind/:id', (req, res, next) => {
    const spec = Object.prototype.hasOwnProperty.call(WHAT, req.params.kind) ? WHAT[req.params.kind] : null;
    if (!spec || req.query.undo !== '1') return next();
    let rows = [], file = null, planned = [];
    try {
      const main = db.prepare(`SELECT * FROM ${spec.rows[0].table} WHERE id = ?`).get(req.params.id);
      if (!main || (spec.skip && spec.skip(main))) return next();
      for (const { table, column } of spec.rows) for (const row of db.prepare(`SELECT * FROM ${table} WHERE ${column} = ?`).all(main.id)) rows.push({ table, row });
      // what is kept under the event's key (who drives, what to bring), for every event that goes
      if (spec.beside) for (const id of rows.map((x) => x.row.id)) for (const table of spec.beside) for (const row of db.prepare(`SELECT * FROM ${table} WHERE event_key = ?`).all(`local:${id}`)) rows.push({ table, row, beside: true });
      if (spec.planned) planned = db.prepare(`SELECT date, slot, title FROM meals WHERE recipe_id = ?`).all(main.id);
      if (spec.file) file = setAside(spec.file(main));
    } catch (e) { console.error('undo: could not keep a copy:', e.message); return next(); }      // the delete itself must still work
    const send = res.json.bind(res);
    const forget = () => { if (file) { try { fs.unlinkSync(file.aside); } catch { /* gone */ } } };
    res.json = (body) => {
      res.json = send;
      if (res.statusCode >= 300 || !body || body.error) { forget(); return send(body); }
      const token = crypto.randomBytes(12).toString('hex');
      const timer = setTimeout(() => drop(token), KEEP_MS); timer.unref();
      kept.set(token, { spec, rows, file, planned, timer });
      return send({ ...body, undo: token });
    };
    next();
  });

  app.post('/api/undo/:token', (req, res) => {
    const k = kept.get(req.params.token);
    if (!k) return res.status(410).json({ error: 'It is too late to undo that.' });
    try {
      db.transaction(() => {
        for (const { table, row, beside } of k.rows) {
          const r = { ...row };
          if (beside) { const c = Object.keys(r); db.prepare(`INSERT OR REPLACE INTO ${table} (${c.join(',')}) VALUES (${c.map(() => '?').join(',')})`).run(...c.map((x) => r[x])); continue; }
          // Taking a day out of a repeating event leaves the row in place: put the old version over it. A changed single day that was not deleted stays as it is.
          const here = k.spec === WHAT.events && db.prepare(`SELECT id FROM events WHERE id = ?`).get(row.id);
          if (here && row !== k.rows[0].row) continue;
          if (here) { db.prepare(`UPDATE events SET date = ?, repeat_rule = ?, repeat_except = ? WHERE id = ?`).run(row.date, row.repeat_rule, row.repeat_except, row.id); continue; }
          for (const c of (k.spec.clear && k.spec.clear[table]) || []) if (c in r) r[c] = null;
          const cols = Object.keys(r);
          db.prepare(`INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => r[c]));
        }
        for (const m of k.planned) db.prepare(`UPDATE meals SET recipe_id = ? WHERE date = ? AND slot = ? AND title = ? AND recipe_id IS NULL`).run(k.rows[0].row.id, m.date, m.slot, m.title);
      })();
    } catch (e) { console.error('undo failed:', e.message); return res.status(409).json({ error: 'Could not bring it back.' }); }
    if (k.file) { const to = path.join(UPLOAD_DIR, k.file.name); try { fs.renameSync(k.file.aside, to); } catch (e) { console.error('undo: the file did not come back:', e.message); } }
    drop(req.params.token);
    k.spec.topics.forEach((t) => broadcastUpdate(t));
    if (k.spec === WHAT.events && eventRestored) k.rows.forEach(({ row, beside }) => { if (!beside) eventRestored(row.id); });      // send it to Google / iCloud again
    res.json({ ok: true });
  });
};
