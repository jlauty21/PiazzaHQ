'use strict';
// Theme recipes: themes written as data (palette, background, a few decorations), made by a person, from a photo, by an AI assistant or from the shared library.
// The format and the readability fixes live in public/js/shared/theme-recipe.js, which the wall and the app use too, so all three agree.
//   GET    /api/theme-recipes            every recipe (newest first), with its recipe object
//   POST   /api/theme-recipes            { recipe, name?, source?, status?, made_by? } -> checked, fixed for readability, saved; answers what was fixed
//   PUT    /api/theme-recipes/:id        { name?, recipe?, status? }
//   DELETE /api/theme-recipes/:id        removes it; any layout that used it goes back to no theme
// A screen shows one by having `recipe:<id>` as its theme (set with POST /api/displays/:id/theme, like any theme). A recipe made by an assistant starts as a "draft": it
// shows in the picker with a "Use it" button and changes nothing on any wall until a person picks it.
// Covered by test/api/theme-recipes.test.js and test/unit/theme-recipe.test.js.
const path = require('path');
const TR = require(path.join(__dirname, '..', 'public', 'js', 'shared', 'theme-recipe.js'));

module.exports = function registerThemeRecipes({ app, db, broadcastUpdate, fs, UPLOAD_DIR, multer, isSlave }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS theme_recipes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      recipe     TEXT NOT NULL,
      source     TEXT NOT NULL DEFAULT 'hand',
      status     TEXT NOT NULL DEFAULT 'ready',
      made_by    TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
  // what the shared theme library keeps about a theme this household shared (the id is public; the token proves the theme is ours and never leaves this box)
  const cols = new Set(db.prepare(`PRAGMA table_info(theme_recipes)`).all().map((c) => c.name));
  for (const c of ['library_id', 'library_token', 'library_author', 'library_location']) if (!cols.has(c)) db.exec(`ALTER TABLE theme_recipes ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`);
  const hooks = {};      // set by src/theme-library.js: beforeDelete(row) stops sharing a theme that is being deleted
  const MAX = 60;
  const SOURCES = ['hand', 'photo', 'ai', 'ai-key', 'library'];
  const STATUSES = ['ready', 'draft'];
  const row = (r) => { if (!r) return null; let recipe = null; try { recipe = JSON.parse(r.recipe); } catch { /* damaged: shown as nothing */ } return { id: r.id, name: r.name, source: r.source, status: r.status, made_by: r.made_by, created_at: r.created_at, recipe, shared: !!r.library_id, library_id: r.library_id || '' }; };
  const get = (id) => row(db.prepare(`SELECT * FROM theme_recipes WHERE id = ?`).get(id));
  // two themes can share a name in the list without harm, but a person picking from it cannot tell them apart, so "Dawn" becomes "Dawn 2"
  function uniqueName(name, exceptId) {
    const taken = new Set(db.prepare(`SELECT id, name FROM theme_recipes`).all().filter((r) => r.id !== exceptId).map((r) => r.name.toLowerCase()));
    let n = name, i = 2; while (taken.has(n.toLowerCase())) n = `${name.slice(0, TR.NAME_MAX - 3)} ${i++}`;
    return n;
  }

  // ── photo backgrounds: a theme a person made on this device may keep one resized JPEG (the browser shrinks it first). Never for assistants or the library. ──
  const PHOTO_SOURCES = ['hand', 'photo'];
  const photoOk = (source) => PHOTO_SOURCES.includes(source);
  // delete stored theme photos that no theme uses any more (and are not brand new: one is uploaded just before the theme that will use it is saved)
  function gcPhotos() {
    if (!fs || !UPLOAD_DIR) return;
    try {
      const used = new Set();
      for (const r of db.prepare(`SELECT recipe FROM theme_recipes`).all()) { try { const p = JSON.parse(r.recipe).photo; if (p && p.file) used.add(p.file); } catch { /* damaged */ } }
      for (const fn of fs.readdirSync(UPLOAD_DIR)) {
        if (!TR.PHOTO_FILE.test(fn) || used.has(fn)) continue;
        try { if (Date.now() - fs.statSync(require('path').join(UPLOAD_DIR, fn)).mtimeMs > 10 * 60 * 1000) fs.unlinkSync(require('path').join(UPLOAD_DIR, fn)); } catch { /* skip */ }
      }
    } catch { /* best effort */ }
  }
  const photoExists = (recipe) => !recipe || !recipe.photo || (fs && UPLOAD_DIR && fs.existsSync(require('path').join(UPLOAD_DIR, recipe.photo.file)));
  if (multer && UPLOAD_DIR) {
    const photoUpload = multer({
      storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, UPLOAD_DIR),
        filename: (req, file, cb) => cb(null, 'themebg_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.jpg'),
      }),
      limits: { fileSize: 6 * 1024 * 1024 },
      fileFilter: (req, file, cb) => cb(null, file.mimetype === 'image/jpeg'),
    });
    // the control app sends a picture it has already shrunk to a JPEG of about 1920 pixels; this keeps it and says its file name
    app.post('/api/theme-recipes/photo', (req, res) => {
      if (isSlave && isSlave()) return res.status(409).json({ error: 'Add a theme photo from your main (host) device.' });
      photoUpload.single('image')(req, res, (err) => {
        if (err) return res.status(400).json({ error: 'That picture is too large. Try a smaller one.' });
        if (!req.file) return res.status(400).json({ error: 'That picture could not be used. Try a JPG or PNG.' });
        res.status(201).json({ file: req.file.filename });
      });
    });
  }

  // checked, fixed for readability and saved: { id, name, status, fixes, recipe } or { error }
  function insertRecipe(b) {
    if (db.prepare(`SELECT COUNT(*) AS n FROM theme_recipes`).get().n >= MAX) return { error: `At most ${MAX} themes. Delete one you no longer use.` };
    const out = TR.normalize(b.recipe, { name: b.name, allowPhoto: photoOk(b.source || 'hand') && !b._noPhoto });
    if (!out.ok) return { error: out.error };
    if (!photoExists(out.recipe)) delete out.recipe.photo;
    if (b.name) out.recipe.name = String(b.name).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, TR.NAME_MAX) || out.recipe.name;
    out.recipe.name = uniqueName(out.recipe.name, 0);
    const source = SOURCES.includes(b.source) ? b.source : 'hand';
    const status = STATUSES.includes(b.status) ? b.status : 'ready';
    const madeBy = String(b.made_by || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
    const r = db.prepare(`INSERT INTO theme_recipes (name, recipe, source, status, made_by) VALUES (?, ?, ?, ?, ?)`).run(out.recipe.name, JSON.stringify(out.recipe), source, status, madeBy);
    gcPhotos();
    return { id: Number(r.lastInsertRowid), name: out.recipe.name, status, fixes: out.fixes, recipe: out.recipe };
  }

  app.get('/api/theme-recipes', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(db.prepare(`SELECT * FROM theme_recipes ORDER BY id DESC`).all().map(row).filter((r) => r.recipe));
  });
  app.get('/api/theme-recipes/:id', (req, res) => {
    const r = get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'That theme is gone.' });
    res.json(r);
  });
  app.post('/api/theme-recipes', (req, res) => {
    const made = insertRecipe(req.body || {});     // (an assistant's own tool call comes through insertRecipe with an assistant source, which never keeps a photo)
    if (made.error) return res.status(400).json({ error: made.error });
    res.status(201).json(made);
  });
  app.put('/api/theme-recipes/:id', (req, res) => {
    const have = get(Number(req.params.id));
    if (!have) return res.status(404).json({ error: 'That theme is gone.' });
    const b = req.body || {};
    let recipe = have.recipe, fixes = [];
    if (b.recipe !== undefined) {
      const out = TR.normalize(b.recipe, { name: have.name, allowPhoto: photoOk(have.source) });
      if (!out.ok) return res.status(400).json({ error: out.error });
      if (!photoExists(out.recipe)) delete out.recipe.photo;
      recipe = out.recipe; fixes = out.fixes;
    }
    let name = have.name;
    if (b.name !== undefined) {
      name = String(b.name).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, TR.NAME_MAX);
      if (!name) return res.status(400).json({ error: 'A theme needs a name.' });
    } else if (b.recipe !== undefined) name = recipe.name;
    name = uniqueName(name, have.id);
    recipe.name = name;
    const status = b.status === undefined ? have.status : (STATUSES.includes(b.status) ? b.status : have.status);
    db.prepare(`UPDATE theme_recipes SET name = ?, recipe = ?, status = ?, updated_at = datetime('now') WHERE id = ?`).run(name, JSON.stringify(recipe), status, have.id);
    // a wall showing it should redraw (renamed, or its colors changed)
    if (db.prepare(`SELECT 1 FROM displays WHERE theme = ?`).get('recipe:' + have.id)) broadcastUpdate('displays');
    gcPhotos();
    res.json({ ok: true, id: have.id, name, status, fixes, recipe });
  });
  app.delete('/api/theme-recipes/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!get(id)) return res.status(404).json({ error: 'That theme is already gone.' });
    if (hooks.beforeDelete) { try { hooks.beforeDelete(db.prepare(`SELECT * FROM theme_recipes WHERE id = ?`).get(id)); } catch { /* the library is best effort */ } }
    let reset = 0;
    db.transaction(() => {
      reset = db.prepare(`UPDATE displays SET theme = '' WHERE theme = ?`).run('recipe:' + id).changes;
      db.prepare(`DELETE FROM theme_recipes WHERE id = ?`).run(id);
    })();
    if (reset) broadcastUpdate('displays');
    gcPhotos();
    res.json({ ok: true, layouts_reset: reset });
  });

  // the theme photos a mirror needs to fetch from this device (see /api/sync/photos)
  const photoFiles = () => { const out = []; for (const r of db.prepare(`SELECT recipe FROM theme_recipes`).all()) { try { const p = JSON.parse(r.recipe).photo; if (p && p.file) out.push(p.file); } catch { /* damaged */ } } return out; };
  return { photoFiles, insertRecipe, hooks, getRecipe: get, isRecipeTheme: (t) => /^recipe:\d+$/.test(String(t || '')), recipeIdOf: (t) => Number(String(t).slice(7)) };
};
