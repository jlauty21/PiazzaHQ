'use strict';
// Templates: the list of ready-made themed starting points, and applying one (creates a NEW display with both layouts).
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api/templates.test.js.
module.exports = function registerTemplatesApi({ getSetting, app, db, broadcastUpdate, slugify, getTemplateSummaries, getTemplate, materializeWidgets }) {
  // Ready-made themed starting points. Applying one creates a NEW display (the
  // user's existing displays are never modified), seeds both orientation layouts
  // from the template, and stamps the theme so the display renders the matching
  // generated background + calendar decorations.

  app.get('/api/templates', (req, res) => {
    // the Custom theme shows the name of the saved theme currently loaded into it ("Dune 3"), not just "Custom"
    let loaded = '';
    try { const id = getSetting && getSetting('custom_theme_loaded_id'); if (id) { const r = db.prepare('SELECT name FROM custom_themes WHERE id = ?').get(Number(id)); if (r) loaded = r.name; } } catch { /* the plain name is fine */ }
    res.json(getTemplateSummaries().map((t) => (t.id === 'custom' && loaded ? { ...t, name: loaded } : t)));
  });

  app.post('/api/templates/apply', (req, res) => {
    const { templateId, name } = req.body;
    const tpl = getTemplate(templateId);
    if (!tpl) return res.status(404).json({ error: 'Unknown template' });

    let displayName = (name && name.trim()) ? name.trim() : tpl.name;
    // never a second layout with the same name: "Evening" becomes "Evening 2"
    const taken = new Set(db.prepare(`SELECT name FROM displays`).all().map((d) => String(d.name || '').trim().toLowerCase()));
    const wanted = displayName; for (let n = 2; taken.has(displayName.toLowerCase()); n++) displayName = `${wanted} ${n}`;
    const slug = slugify(displayName);
    const maxOrder = db.prepare(`SELECT MAX(sort_order) as m FROM displays`).get().m || 0;

    const landscape = JSON.stringify(materializeWidgets(tpl.landscape, tpl.calDecor));
    const portrait  = JSON.stringify(materializeWidgets(tpl.portrait,  tpl.calDecor));

    const tx = db.transaction(() => {
      const result = db.prepare(
        `INSERT INTO displays (name, slug, sort_order, theme) VALUES (?, ?, ?, ?)`
      ).run(displayName, slug, maxOrder + 1, tpl.id);
      const id = result.lastInsertRowid;
      db.prepare(`INSERT OR REPLACE INTO layouts (display_id, orientation, widgets) VALUES (?, 'landscape', ?)`).run(id, landscape);
      db.prepare(`INSERT OR REPLACE INTO layouts (display_id, orientation, widgets) VALUES (?, 'portrait', ?)`).run(id, portrait);
      return id;
    });
    const newId = tx();

    broadcastUpdate('displays');
    res.status(201).json(db.prepare(`SELECT * FROM displays WHERE id = ?`).get(newId));
  });

  // Change the look of an EXISTING layout without touching its widgets. The theme itself is only
  // the display's `theme` value (the wall draws the background and colors from it live). The one
  // thing a theme leaves inside widgets is the calendar decoration (Post-it notes, icons), so
  // `matchCalendar: true` also sets that on the calendar widgets of both orientations (none when the
  // theme has no decoration). Left off, no widget is changed.
  // A few template ids (photoframe, dailydigest, commandcenter, backtoschool) are whole-layout presets
  // with no scene of their own, so as a plain theme they would silently do nothing: refused here.
  const NO_SCENE = new Set(['photoframe', 'dailydigest', 'commandcenter', 'backtoschool']);
  const CAL_TYPES = new Set(['minical', 'upcoming', 'today', 'agenda']);
  app.post('/api/displays/:id/theme', (req, res) => {
    const display = db.prepare(`SELECT * FROM displays WHERE id = ?`).get(req.params.id);
    if (!display) return res.status(404).json({ error: 'Display not found' });
    const theme = String((req.body && req.body.theme) || '').trim();
    // a theme made as a recipe (by hand, from a photo, by an assistant, from the library) is `recipe:<id>`; picking a draft one makes it a normal one
    const recipeId = /^recipe:(\d+)$/.exec(theme);
    if (recipeId && !db.prepare(`SELECT 1 FROM theme_recipes WHERE id = ?`).get(Number(recipeId[1]))) return res.status(404).json({ error: 'That theme is gone.' });
    if (recipeId) db.prepare(`UPDATE theme_recipes SET status = 'ready' WHERE id = ?`).run(Number(recipeId[1]));
    const tpl = theme && !recipeId ? getTemplate(theme) : null;
    if (theme && !recipeId && (!tpl || NO_SCENE.has(theme))) return res.status(400).json({ error: 'Unknown theme' });
    const matchCalendar = !!(req.body && req.body.matchCalendar);
    const decor = tpl && tpl.calDecor && tpl.calDecor !== 'none' ? tpl.calDecor : '';
    let changed = 0;
    db.transaction(() => {
      db.prepare(`UPDATE displays SET theme = ? WHERE id = ?`).run(theme, display.id);
      if (!matchCalendar) return;
      for (const row of db.prepare(`SELECT orientation, widgets FROM layouts WHERE display_id = ?`).all(display.id)) {
        let widgets; try { widgets = JSON.parse(row.widgets); } catch { continue; }
        if (!Array.isArray(widgets)) continue;
        let touched = false;
        for (const w of widgets) {
          if (!w || !CAL_TYPES.has(w.type)) continue;
          if (decor) { if (w.calDecor !== decor) { w.calDecor = decor; touched = true; changed++; } }
          else if (w.calDecor && w.calDecor !== 'none') { delete w.calDecor; touched = true; changed++; }
        }
        if (touched) db.prepare(`UPDATE layouts SET widgets = ? WHERE display_id = ? AND orientation = ?`).run(JSON.stringify(widgets), display.id, row.orientation);
      }
    })();
    broadcastUpdate('displays');
    if (changed) broadcastUpdate('layout', display.id);
    res.json({ ok: true, display: db.prepare(`SELECT * FROM displays WHERE id = ?`).get(display.id), calendarWidgetsChanged: changed });
  });
};
