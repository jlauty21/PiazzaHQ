'use strict';
// The shared theme library, from this device's side (the library itself lives on piazzahq.com, src/theme-library.js on the server). Like the recipe library, the browser never
// talks to that server: it asks this one, which asks the library with the same key the feedback form uses.
//   Browse and add:  GET  /api/theme-library/status | themes | themes/:id,   POST /api/theme-library/themes/:id/add | report
//   Share your own:  POST /api/theme-recipes/:id/share (share), PUT (update the shared copy), DELETE (stop sharing)
// A theme is only data (colors, a background style, a font from a short list, a few emoji or shapes), so adding one is a single tap, with nothing to download. What comes back is
// run through the same checks as a theme made here (public/js/shared/theme-recipe.js), so a library theme can never be unreadable or carry anything but data. The author confirms the
// library's own sharing line (fetched from it, so its wording can change without an app update) and chooses the name shown. The secret the library gives back when sharing is
// kept in the theme row and never leaves this server. Deleting a shared theme stops sharing it. If the library cannot be reached, or does not exist yet on the server, the
// status says unavailable and the app shows nothing about it. Covered by test/api/theme-library.test.js.
const path = require('path');
const TR = require(path.join(__dirname, '..', 'public', 'js', 'shared', 'theme-recipe.js'));

module.exports = function registerThemeLibrary({ app, db, themeRecipes, isSlave, broadcastUpdate, central, URL }) {
  const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const ID = /^t_[0-9a-f]{12}$/;

  async function ask(method, p, body, opts = {}) {
    const base = central.base();
    if (!base) return { status: 0, json: null };
    let url; try { url = new URL(base + p); } catch { return { status: 0, json: null }; }
    const key = central.key();
    try {
      const res = await central.fetch(url, { method, headers: { Accept: 'application/json', ...(key ? { 'x-feedback-key': key } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) }, body: body ? JSON.stringify(body) : undefined, timeoutMs: opts.timeoutMs || 12000 });
      let json = null; try { json = await res.json(); } catch { /* no body */ }
      return { status: res.status, json };
    } catch { return { status: 0, json: null }; }
  }
  function fail(res, r, fallback) {
    if ([400, 404, 409, 429].includes(r.status) && r.json && r.json.error) return res.status(r.status).json({ error: r.json.error });
    if (r.status === 404) return res.status(404).json({ error: 'That theme is not in the library any more.' });
    return res.status(502).json({ error: fallback || 'The theme library could not be reached right now. Try again in a little while.' });
  }

  let cached = { at: 0, data: { available: false } };
  async function libraryStatus() {
    if (Date.now() - cached.at < (cached.data.available ? 60000 : 20000)) return cached.data;
    const r = await ask('GET', '/api/v1/theme-library/status', null, { timeoutMs: 6000 });
    cached = { at: Date.now(), data: r.status === 200 && r.json && r.json.available ? { available: true, terms_version: r.json.terms_version, terms_text: String(r.json.terms_text || ''), count: r.json.count || 0 } : { available: false } };
    return cached.data;
  }
  app.get('/api/theme-library/status', async (req, res) => { res.json(await libraryStatus()); });

  // a library theme as the app shows it: normalized here, so what is previewed is exactly what an add would save
  function shown(t) {
    const n = TR.normalize(t && t.recipe, { name: t && t.name });
    if (!n.ok) return null;
    return { id: t.id, name: clean(t.name, TR.NAME_MAX) || n.recipe.name, author: clean(t.author, 40), location: clean(t.location, 60), added: Number(t.added) || 0, recipe: n.recipe };
  }
  app.get('/api/theme-library/themes', async (req, res) => {
    const qs = new URLSearchParams();
    for (const k of ['q', 'mood', 'limit', 'offset']) if (req.query[k] !== undefined && String(req.query[k]) !== '') qs.set(k, String(req.query[k]).slice(0, 80));
    const r = await ask('GET', '/api/v1/theme-library/themes?' + qs.toString());
    if (r.status !== 200 || !r.json) return fail(res, r);
    res.json({ total: r.json.total || 0, themes: (r.json.themes || []).map(shown).filter(Boolean) });
  });
  app.get('/api/theme-library/themes/:id', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: 'That theme is not in the library any more.' });
    const r = await ask('GET', '/api/v1/theme-library/themes/' + req.params.id);
    if (r.status !== 200 || !r.json) return fail(res, r);
    const t = shown(r.json);
    if (!t) return res.status(502).json({ error: 'That theme could not be read.' });
    res.json(t);
  });

  app.post('/api/theme-library/themes/:id/add', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: 'That theme is not in the library any more.' });
    const r = await ask('GET', '/api/v1/theme-library/themes/' + req.params.id);
    if (r.status !== 200 || !r.json) return fail(res, r);
    const t = shown(r.json);
    if (!t) return res.status(502).json({ error: 'That theme could not be read.' });
    const made = themeRecipes.insertRecipe({ recipe: t.recipe, name: t.name, source: 'library', status: 'ready', made_by: t.author });
    if (made.error) return res.status(400).json({ error: made.error });
    ask('POST', '/api/v1/theme-library/themes/' + req.params.id + '/added', { device_id: central.deviceId() }).catch(() => {});      // only a count on their side; never blocks the add
    res.status(201).json({ id: made.id, name: made.name, recipe: made.recipe, fixes: made.fixes });
  });
  app.post('/api/theme-library/themes/:id/report', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: 'That theme is not in the library any more.' });
    const b = req.body || {};
    const r = await ask('POST', '/api/v1/theme-library/themes/' + req.params.id + '/report', { device_id: central.deviceId(), reason: ['copyright', 'offensive', 'spam', 'other'].includes(b.reason) ? b.reason : 'other', note: clean(b.note, 300) });
    if (r.status !== 200 || !r.json) return fail(res, r, 'The report could not be sent right now. Try again in a little while.');
    res.json({ ok: true });
  });

  // ── share one of our own ─────────────────────────────────────────────────────────────────────
  const hasPhoto = (row) => { try { return !!JSON.parse(row.recipe).photo; } catch { return false; } };
  const rowOf = (id) => db.prepare(`SELECT * FROM theme_recipes WHERE id = ?`).get(Number(id));
  const publicRow = (id) => { const r = themeRecipes.getRecipe(Number(id)); return r; };
  function payloadFor(row, b) {
    let recipe = null; try { recipe = JSON.parse(row.recipe); } catch { /* damaged */ }
    return { device_id: central.deviceId(), name: row.name, author_name: clean(b.author_name, 40), author_location: clean(b.author_location, 60), recipe };
  }
  const forget = (id) => db.prepare(`UPDATE theme_recipes SET library_id = '', library_token = '', library_author = '', library_location = '' WHERE id = ?`).run(id);

  app.post('/api/theme-recipes/:id/share', async (req, res) => {
    const row = rowOf(req.params.id);
    if (!row) return res.status(404).json({ error: 'That theme is gone.' });
    const b = req.body || {};
    if (isSlave()) return res.status(409).json({ error: 'Share themes from your main (host) device.' });
    if (row.source === 'library') return res.status(400).json({ error: 'This theme came from the library, so it is already shared there.' });
    if (row.status === 'draft') return res.status(400).json({ error: 'Use the theme on a layout first, then you can share it.' });
    if (hasPhoto(row)) return res.status(400).json({ error: 'A theme with a photo background cannot be shared, because the picture is yours. Remove the photo to share its colors.' });
    if (row.library_id) return res.status(409).json({ error: 'This theme is already shared. Use Update shared copy to change it.' });
    if (b.terms_accepted !== true) return res.status(400).json({ error: 'Confirm the sharing line first.' });
    const st = await libraryStatus();
    if (!st.available) return res.status(502).json({ error: 'The theme library is not available right now.' });
    const r = await ask('POST', '/api/v1/theme-library/themes', { ...payloadFor(row, b), terms_accepted: true, terms_version: st.terms_version }, { timeoutMs: 20000 });
    if (r.status !== 201 || !r.json || !r.json.id) return fail(res, r, 'The theme could not be shared right now. Try again in a little while.');
    db.prepare(`UPDATE theme_recipes SET library_id = ?, library_token = ?, library_author = ?, library_location = ? WHERE id = ?`).run(r.json.id, r.json.owner_token, clean(b.author_name, 40), clean(b.author_location, 60), row.id);
    res.status(201).json({ ok: true, theme: publicRow(row.id) });
  });
  app.put('/api/theme-recipes/:id/share', async (req, res) => {
    const row = rowOf(req.params.id);
    if (!row) return res.status(404).json({ error: 'That theme is gone.' });
    if (isSlave()) return res.status(409).json({ error: 'Share themes from your main (host) device.' });
    if (!row.library_id) return res.status(409).json({ error: 'This theme is not shared.' });
    if (hasPhoto(row)) return res.status(400).json({ error: 'A theme with a photo background cannot be shared, because the picture is yours. Remove the photo to share its colors.' });
    const b = { ...(req.body || {}) }; if (b.author_name === undefined) b.author_name = row.library_author; if (b.author_location === undefined) b.author_location = row.library_location;
    const r = await ask('PUT', '/api/v1/theme-library/themes/' + row.library_id, payloadFor(row, b), { headers: { 'x-owner-token': row.library_token }, timeoutMs: 20000 });
    if (r.status === 404 || r.status === 403) { forget(row.id); return res.status(404).json({ error: 'The theme library no longer has this theme, so it is not shared any more.' }); }
    if (r.status !== 200) return fail(res, r, 'The shared copy could not be updated right now. Try again in a little while.');
    db.prepare(`UPDATE theme_recipes SET library_author = ?, library_location = ? WHERE id = ?`).run(clean(b.author_name, 40), clean(b.author_location, 60), row.id);
    res.json({ ok: true, theme: publicRow(row.id) });
  });
  app.delete('/api/theme-recipes/:id/share', async (req, res) => {
    const row = rowOf(req.params.id);
    if (!row) return res.status(404).json({ error: 'That theme is gone.' });
    if (!row.library_id) return res.json({ ok: true, theme: publicRow(row.id) });
    if (isSlave()) return res.status(409).json({ error: 'Stop sharing from your main (host) device.' });
    const r = await ask('DELETE', '/api/v1/theme-library/themes/' + row.library_id, null, { headers: { 'x-owner-token': row.library_token } });
    if (r.status === 0 || r.status >= 500 || r.status === 401) return res.status(502).json({ error: 'The theme library could not be reached, so the theme is still shared. Try again in a little while.' });
    forget(row.id);
    res.json({ ok: true, theme: publicRow(row.id) });
  });

  // deleting a shared theme here stops sharing it (best effort: the secret is only in this row)
  themeRecipes.hooks.beforeDelete = (row) => {
    if (!row || !row.library_id) return;
    ask('DELETE', '/api/v1/theme-library/themes/' + row.library_id, null, { headers: { 'x-owner-token': row.library_token } }).catch(() => {});
  };
  void broadcastUpdate;
};
