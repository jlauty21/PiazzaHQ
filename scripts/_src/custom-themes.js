'use strict';
// Saved custom-theme library: snapshot the live background/decoration slots under a name, rename, overwrite, load back, delete.
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api/custom-themes.test.js.
const { imageInfo } = require('./image-info.js');

module.exports = function registerCustomThemes({ fs, path, CUSTOM_THEME_DIR, app, db, uploadFilePath, broadcastUpdate, getSetting, removeCustomThemeFile, copyCustomThemeFile, setSetting }) {
  // Who made a saved theme, when it was not a person in this app: the assistant's key name ('' for every theme made here).
  try { db.prepare('SELECT made_by FROM custom_themes LIMIT 1').get(); } catch { db.exec("ALTER TABLE custom_themes ADD COLUMN made_by TEXT NOT NULL DEFAULT ''"); }

  // Save a theme from pictures sent as base64 (an AI assistant's custom theme art, via src/agent-custom-theme.js): one background and up to three decorations. It is only SAVED, never loaded
  // into the live slots, so no screen changes until a person taps Load. Every picture is checked from its bytes: a real PNG/JPEG/WebP (decorations: PNG only), within a size and a pixel
  // limit, never anything a browser would run (an SVG, HTML).
  const LIMITS = { bg: { bytes: 6 * 1048576, px: 4096 }, deco: { bytes: 2 * 1048576, px: 1024 } };
  const MAX_FROM_ASSISTANTS = 10;
  const BEHAVIORS = ['top', 'bottom', 'left', 'right', 'random'];
  function decodePicture(value, kind, label) {
    const text = String(value || '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    if (!text || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(text)) throw new Error(`The ${label} picture is not valid base64.`);
    const buf = Buffer.from(text, 'base64');
    const lim = LIMITS[kind];
    if (buf.length > lim.bytes) throw new Error(`The ${label} picture is too big (${Math.round(lim.bytes / 1048576)} MB at most).`);
    const info = imageInfo(buf);
    if (!info || (kind === 'deco' ? info.type !== 'png' : !['png', 'jpeg', 'webp'].includes(info.type))) throw new Error(`The ${label} picture must be a ${kind === 'deco' ? 'PNG (with a see-through background)' : 'PNG, JPEG or WebP'} file.`);
    if (info.width > lim.px || info.height > lim.px) throw new Error(`The ${label} picture is too large (${lim.px} pixels on a side at most; it is ${info.width} x ${info.height}).`);
    return { buf, info };
  }
  app.post('/api/custom-themes/import', (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
    const madeBy = String(b.made_by || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
    if (!name) return res.status(400).json({ error: 'A name is required.' });
    if (!madeBy) return res.status(400).json({ error: 'Say who made it.' });
    const decos = Array.isArray(b.decorations) ? b.decorations.slice(0, 3) : [];
    if (!b.background && !decos.length) return res.status(400).json({ error: 'Send a background picture, a decoration, or both.' });
    const same = db.prepare('SELECT * FROM custom_themes WHERE made_by = ? AND lower(name) = lower(?)').get(madeBy, name);
    if (!same && db.prepare("SELECT COUNT(*) AS n FROM custom_themes WHERE made_by <> ''").get().n >= MAX_FROM_ASSISTANTS) {
      return res.status(400).json({ error: `There are already ${MAX_FROM_ASSISTANTS} custom themes made by assistants. Ask the person to delete some in Settings, Custom Theme, then make more.` });
    }
    let pics;
    try {
      pics = { bg: b.background ? decodePicture(b.background, 'bg', 'background') : null, deco: decos.map((d, i) => decodePicture(d && d.image, 'deco', 'decoration ' + (i + 1))) };
    } catch (e) { return res.status(400).json({ error: e.message }); }
    const stamp = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const written = [];
    const put = (prefix, p) => { const fname = `${prefix}_${stamp}${p.info.ext}`; fs.writeFileSync(path.join(CUSTOM_THEME_DIR, fname), p.buf); written.push(fname); return '/uploads/custom-theme/' + fname; };
    try {
      const bg = pics.bg ? put('saved-bg', pics.bg) : '';
      const d = [0, 1, 2].map((i) => (pics.deco[i] ? put('saved-deco' + (i + 1), pics.deco[i]) : ''));
      const beh = (i) => (decos[i] && BEHAVIORS.includes(decos[i].behavior) ? decos[i].behavior : 'random');
      if (same) {
        // the same assistant sending the same name again: the pictures it sent replace those parts, the rest of the theme stays
        const old = { bg: same.bg_file, d: [same.deco1_file, same.deco2_file, same.deco3_file], b: [same.deco1_behavior, same.deco2_behavior, same.deco3_behavior] };
        const next = { bg: bg || old.bg, d: [0, 1, 2].map((i) => d[i] || old.d[i]), b: [0, 1, 2].map((i) => (d[i] ? beh(i) : old.b[i])) };
        db.prepare("UPDATE custom_themes SET bg_file=?, deco1_file=?, deco1_behavior=?, deco2_file=?, deco2_behavior=?, deco3_file=?, deco3_behavior=?, updated_at=datetime('now') WHERE id=?")
          .run(next.bg, next.d[0], next.b[0], next.d[1], next.b[1], next.d[2], next.b[2], same.id);
        for (const f of [bg ? old.bg : '', ...[0, 1, 2].map((i) => (d[i] ? old.d[i] : ''))]) { if (f) { try { fs.unlinkSync(uploadFilePath(f)); } catch { /* already gone */ } } }
        return res.status(200).json({ ...db.prepare('SELECT * FROM custom_themes WHERE id = ?').get(same.id), updated: true });
      }
      const r = db.prepare(`INSERT INTO custom_themes (name, bg_file, deco1_file, deco1_behavior, deco2_file, deco2_behavior, deco3_file, deco3_behavior, made_by) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(name, bg, d[0], beh(0), d[1], beh(1), d[2], beh(2), madeBy);
      res.status(201).json(db.prepare('SELECT * FROM custom_themes WHERE id = ?').get(r.lastInsertRowid));
    } catch (e) {
      for (const f of written) { try { fs.unlinkSync(path.join(CUSTOM_THEME_DIR, f)); } catch { /* best effort */ } }
      res.status(500).json({ error: 'Could not save the theme.' });
    }
  });

  // List every saved theme (background/decorations already reflected in the live
  // slots don't need re-fetching from this response — the client already has that).
  app.get('/api/custom-themes', (req, res) => {
    res.json(db.prepare(`SELECT * FROM custom_themes ORDER BY updated_at DESC, id DESC`).all());
  });
  // Save the CURRENT live custom-theme slots as a new named theme. Copies the
  // files rather than referencing the live ones, so later live edits can't
  // corrupt this snapshot.
  app.post('/api/custom-themes', (req, res) => {
    const name = (req.body && req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'A name is required.' });
    const live = {
      bg: getSetting('custom_theme_bg') || '',
      deco1: getSetting('custom_theme_deco1') || '', deco1b: getSetting('custom_theme_deco1_behavior') || 'random',
      deco2: getSetting('custom_theme_deco2') || '', deco2b: getSetting('custom_theme_deco2_behavior') || 'random',
      deco3: getSetting('custom_theme_deco3') || '', deco3b: getSetting('custom_theme_deco3_behavior') || 'random',
    };
    if (!live.bg && !live.deco1 && !live.deco2 && !live.deco3) {
      return res.status(400).json({ error: 'Build a custom theme first — upload a background or a decoration.' });
    }
    const bgFile = copyCustomThemeFile(live.bg, 'saved-bg');
    const deco1File = copyCustomThemeFile(live.deco1, 'saved-deco1');
    const deco2File = copyCustomThemeFile(live.deco2, 'saved-deco2');
    const deco3File = copyCustomThemeFile(live.deco3, 'saved-deco3');
    const r = db.prepare(`INSERT INTO custom_themes
    (name, bg_file, deco1_file, deco1_behavior, deco2_file, deco2_behavior, deco3_file, deco3_behavior)
    VALUES (?,?,?,?,?,?,?,?)`).run(name, bgFile, deco1File, live.deco1b, deco2File, live.deco2b, deco3File, live.deco3b);
    setSetting('custom_theme_loaded_id', String(r.lastInsertRowid));      // the live slots now ARE this saved theme
    res.status(201).json(db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(r.lastInsertRowid));
  });
  // Rename a saved theme.
  app.put('/api/custom-themes/:id', (req, res) => {
    const theme = db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(req.params.id);
    if (!theme) return res.status(404).json({ error: 'Theme not found.' });
    const name = (req.body && req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'A name is required.' });
    db.prepare(`UPDATE custom_themes SET name = ?, updated_at = datetime('now') WHERE id = ?`).run(name, theme.id);
    res.json(db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(theme.id));
  });
  // Overwrite a saved theme's files with whatever is CURRENTLY in the live
  // slots — "save my edits back to this theme" after loading + tweaking it.
  app.post('/api/custom-themes/:id/update', (req, res) => {
    const theme = db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(req.params.id);
    if (!theme) return res.status(404).json({ error: 'Theme not found.' });
    // Remove this theme's OWN old files (not the live ones) before replacing them.
    for (const f of [theme.bg_file, theme.deco1_file, theme.deco2_file, theme.deco3_file]) {
      if (!f) continue;
      const p = uploadFilePath(f);
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch {}
    }
    const live = {
      bg: getSetting('custom_theme_bg') || '',
      deco1: getSetting('custom_theme_deco1') || '', deco1b: getSetting('custom_theme_deco1_behavior') || 'random',
      deco2: getSetting('custom_theme_deco2') || '', deco2b: getSetting('custom_theme_deco2_behavior') || 'random',
      deco3: getSetting('custom_theme_deco3') || '', deco3b: getSetting('custom_theme_deco3_behavior') || 'random',
    };
    const bgFile = copyCustomThemeFile(live.bg, 'saved-bg');
    const deco1File = copyCustomThemeFile(live.deco1, 'saved-deco1');
    const deco2File = copyCustomThemeFile(live.deco2, 'saved-deco2');
    const deco3File = copyCustomThemeFile(live.deco3, 'saved-deco3');
    db.prepare(`UPDATE custom_themes SET bg_file=?, deco1_file=?, deco1_behavior=?, deco2_file=?, deco2_behavior=?,
              deco3_file=?, deco3_behavior=?, updated_at=datetime('now') WHERE id=?`)
      .run(bgFile, deco1File, live.deco1b, deco2File, live.deco2b, deco3File, live.deco3b, theme.id);
    setSetting('custom_theme_loaded_id', String(theme.id));
    res.json(db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(theme.id));
  });
  // Load a saved theme INTO the live working slots — copies its files into the
  // live slots (again, copies, so tweaking after loading doesn't touch the saved
  // snapshot). Any display currently set to "Custom" picks this up immediately.
  app.post('/api/custom-themes/:id/load', (req, res) => {
    const theme = db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(req.params.id);
    if (!theme) return res.status(404).json({ error: 'Theme not found.' });
    removeCustomThemeFile('custom_theme_bg');
    removeCustomThemeFile('custom_theme_deco1');
    removeCustomThemeFile('custom_theme_deco2');
    removeCustomThemeFile('custom_theme_deco3');
    setSetting('custom_theme_bg', copyCustomThemeFile(theme.bg_file, 'bg'));
    setSetting('custom_theme_deco1', copyCustomThemeFile(theme.deco1_file, 'deco1'));
    setSetting('custom_theme_deco1_behavior', theme.deco1_behavior || 'random');
    setSetting('custom_theme_deco2', copyCustomThemeFile(theme.deco2_file, 'deco2'));
    setSetting('custom_theme_deco2_behavior', theme.deco2_behavior || 'random');
    setSetting('custom_theme_deco3', copyCustomThemeFile(theme.deco3_file, 'deco3'));
    setSetting('custom_theme_deco3_behavior', theme.deco3_behavior || 'random');
    setSetting('custom_theme_loaded_id', String(theme.id));      // the picker and the layout cards show this name for the Custom theme
    broadcastUpdate('displays');
    res.json({ ok: true, loadedThemeId: theme.id, loadedThemeName: theme.name });
  });
  app.delete('/api/custom-themes/:id', (req, res) => {
    const theme = db.prepare(`SELECT * FROM custom_themes WHERE id = ?`).get(req.params.id);
    if (!theme) return res.status(404).json({ error: 'Theme not found.' });
    for (const f of [theme.bg_file, theme.deco1_file, theme.deco2_file, theme.deco3_file]) {
      if (!f) continue;
      const p = uploadFilePath(f);
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch {}
    }
    db.prepare(`DELETE FROM custom_themes WHERE id = ?`).run(theme.id);
    res.json({ ok: true });
  });
};
