'use strict';
// Scheduled themes (feedback #71): "put the Christmas theme on from Dec 1 to Jan 2 every year", "show the Birthday theme on the day of any event with Birthday in its name".
// A rule says WHEN (a yearly date range, or "when a calendar event whose title contains X is on, starting N days before") and WHICH theme, on which layouts (all, or chosen).
// The host checks every minute. When a rule starts it puts its theme on each layout it covers and remembers what that layout had; when it ends it puts that back.
// If someone changes a layout's theme by hand while a rule is on, the rule leaves that layout alone until the rule ends (a person always wins over a schedule).
// Events rules beat date rules (they are the more specific), then the older rule wins. Only the host runs rules; a mirror gets the result with the rest of the layout data.
//   GET  /api/theme-rules                   the rules, each with `active_now` and `missing_theme`
//   POST /api/theme-rules, PUT/DELETE /:id  { name, kind: 'dates'|'event', start 'MM-DD', end 'MM-DD', match, days_before, theme, displays: [ids] (empty = all), enabled }
//   GET  /api/theme-rules/status            what is on right now: [{ display, theme, rule }]
// Pure rule check (ruleActive) is covered by test/unit/theme-rules.test.js, the whole thing by test/api/theme-rules.test.js.
const MAX_RULES = 30;
const MD = /^(\d{2})-(\d{2})$/;
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function validMD(s) {
  const m = MD.exec(String(s || ''));
  if (!m) return false;
  const mo = Number(m[1]), d = Number(m[2]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= DAYS_IN[mo - 1];
}
const addDays = (ymd, n) => { const t = new Date(ymd + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// Is this rule on today? `today` is "YYYY-MM-DD" in the family's own time; `events` are [{ title, date, end_date }] near today.
function ruleActive(rule, today, events) {
  if (!rule || !rule.enabled) return false;
  if (rule.kind === 'dates') {
    if (!validMD(rule.start) || !validMD(rule.end)) return false;
    const md = today.slice(5);
    // a range that crosses New Year (12-01 .. 01-02) is on from the start to the end of the year and from January to the end
    return rule.start <= rule.end ? md >= rule.start && md <= rule.end : md >= rule.start || md <= rule.end;
  }
  if (rule.kind === 'event') {
    const needle = String(rule.match || '').trim().toLowerCase();
    if (!needle) return false;
    const before = Math.max(0, Math.min(14, Number(rule.days_before) || 0));
    return (events || []).some((e) => {
      if (!e || !String(e.title || '').toLowerCase().includes(needle)) return false;
      const from = addDays(e.date, -before), to = e.end_date && e.end_date >= e.date ? e.end_date : e.date;
      return today >= from && today <= to;
    });
  }
  return false;
}

module.exports = function registerThemeRules({ app, db, broadcastUpdate, isSlave, localDateStr, getTemplate, start = true }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS theme_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL, start TEXT NOT NULL DEFAULT '', end TEXT NOT NULL DEFAULT '',
      match TEXT NOT NULL DEFAULT '', days_before INTEGER NOT NULL DEFAULT 0, theme TEXT NOT NULL, displays TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT (datetime('now'))
    );
    -- what a rule did to a layout, so it can be put back: the theme the layout had before, the one the rule put on, and whether a person changed it meanwhile
    CREATE TABLE IF NOT EXISTS theme_rule_state (
      display_id INTEGER PRIMARY KEY, rule_id INTEGER NOT NULL, base_theme TEXT NOT NULL DEFAULT '', applied_theme TEXT NOT NULL, suppressed INTEGER NOT NULL DEFAULT 0
    );
  `);

  const themeExists = (t) => {
    const m = /^recipe:(\d+)$/.exec(t);
    if (m) return !!db.prepare(`SELECT 1 FROM theme_recipes WHERE id = ?`).get(Number(m[1]));
    return !!(t && getTemplate && getTemplate(t));
  };
  const shape = (r) => ({ id: r.id, name: r.name, kind: r.kind, start: r.start, end: r.end, match: r.match, days_before: r.days_before, theme: r.theme, displays: (() => { try { return JSON.parse(r.displays); } catch { return []; } })(), enabled: !!r.enabled });
  const allRules = () => db.prepare(`SELECT * FROM theme_rules ORDER BY id ASC`).all().map(shape);

  function eventsNear(today) {
    const hi = addDays(today, 15);                                   // an event can start up to 14 days ahead
    const own = db.prepare(`SELECT title, date, end_date FROM events WHERE date <= ? AND COALESCE(end_date, date) >= ?`).all(hi, addDays(today, -1));
    let feed = [];
    try { feed = db.prepare(`SELECT ie.title, ie.date, ie.end_date FROM ical_events ie JOIN ical_feeds f ON f.id = ie.feed_id WHERE f.enabled = 1 AND ie.date <= ? AND COALESCE(ie.end_date, ie.date) >= ?`).all(hi, addDays(today, -1)); } catch { /* no feeds table yet */ }
    return [...own, ...feed];
  }

  // the rule that should be on for this layout right now (or null)
  function winnerFor(displayId, rules, today, events) {
    const live = rules.filter((r) => r.enabled && (!r.displays.length || r.displays.includes(displayId)) && themeExists(r.theme) && ruleActive(r, today, events));
    return live.find((r) => r.kind === 'event') || live[0] || null;
  }

  function tick(todayOverride) {
    if (isSlave && isSlave()) return { skipped: true };
    const today = todayOverride || localDateStr();
    const rules = allRules(), events = rules.some((r) => r.enabled && r.kind === 'event') ? eventsNear(today) : [];
    let changed = false;
    const setTheme = (id, theme) => { db.prepare(`UPDATE displays SET theme = ? WHERE id = ?`).run(theme, id); changed = true; };
    db.transaction(() => {
      db.prepare(`DELETE FROM theme_rule_state WHERE display_id NOT IN (SELECT id FROM displays)`).run();
      for (const d of db.prepare(`SELECT id, theme FROM displays`).all()) {
        const cur = d.theme || '';
        const st = db.prepare(`SELECT * FROM theme_rule_state WHERE display_id = ?`).get(d.id);
        const win = winnerFor(d.id, rules, today, events);
        if (win) {
          if (st && st.suppressed && st.rule_id === win.id) continue;                    // a person took over during this rule: leave it
          if (st && !st.suppressed && cur !== st.applied_theme) {                          // changed by hand while a rule was on
            db.prepare(`UPDATE theme_rule_state SET suppressed = 1, rule_id = ? WHERE display_id = ?`).run(win.id, d.id);
            continue;
          }
          if (cur === win.theme) { if (!st) db.prepare(`INSERT INTO theme_rule_state (display_id, rule_id, base_theme, applied_theme) VALUES (?,?,?,?)`).run(d.id, win.id, '', win.theme); else db.prepare(`UPDATE theme_rule_state SET rule_id = ?, suppressed = 0 WHERE display_id = ?`).run(win.id, d.id); continue; }
          const base = st && !st.suppressed ? st.base_theme : cur;
          setTheme(d.id, win.theme);
          db.prepare(`INSERT INTO theme_rule_state (display_id, rule_id, base_theme, applied_theme, suppressed) VALUES (?,?,?,?,0)
            ON CONFLICT(display_id) DO UPDATE SET rule_id = excluded.rule_id, base_theme = excluded.base_theme, applied_theme = excluded.applied_theme, suppressed = 0`).run(d.id, win.id, base, win.theme);
        } else if (st) {
          if (!st.suppressed && cur === st.applied_theme) setTheme(d.id, themeExists(st.base_theme) ? st.base_theme : '');   // the rule ended: put back what was there
          db.prepare(`DELETE FROM theme_rule_state WHERE display_id = ?`).run(d.id);
        }
      }
    })();
    if (changed) broadcastUpdate('displays');
    return { changed };
  }

  // ── routes ────────────────────────────────────────────────────────────────
  function readRule(body, existing) {
    const b = body || {};
    const kind = b.kind !== undefined ? b.kind : existing && existing.kind;
    if (kind !== 'dates' && kind !== 'event') return { error: 'Pick dates or a calendar event.' };
    const name = String(b.name !== undefined ? b.name : (existing && existing.name) || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 60);
    if (!name) return { error: 'Give the rule a name.' };
    const theme = String(b.theme !== undefined ? b.theme : (existing && existing.theme) || '').trim();
    if (!theme) return { error: 'Pick a theme for the rule.' };
    if (!themeExists(theme)) return { error: 'That theme is gone. Pick another.' };
    const out = { name, kind, theme, start: '', end: '', match: '', days_before: 0 };
    if (kind === 'dates') {
      out.start = String(b.start !== undefined ? b.start : (existing && existing.start) || ''); out.end = String(b.end !== undefined ? b.end : (existing && existing.end) || '');
      if (!validMD(out.start) || !validMD(out.end)) return { error: 'Pick a start and an end date (month and day).' };
    } else {
      out.match = String(b.match !== undefined ? b.match : (existing && existing.match) || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 60);
      if (out.match.length < 2) return { error: 'Type a word that is in the event name, at least 2 letters.' };
      const n = Number(b.days_before !== undefined ? b.days_before : (existing && existing.days_before) || 0);
      if (!Number.isInteger(n) || n < 0 || n > 14) return { error: 'Days before must be from 0 to 14.' };
      out.days_before = n;
    }
    let displays = b.displays !== undefined ? b.displays : existing && existing.displays;
    if (!Array.isArray(displays)) displays = [];
    displays = [...new Set(displays.map(Number).filter((n) => Number.isInteger(n)))];
    const known = new Set(db.prepare(`SELECT id FROM displays`).all().map((d) => d.id));
    if (displays.some((n) => !known.has(n))) return { error: 'One of the layouts is gone. Pick again.' };
    out.displays = JSON.stringify(displays);
    out.enabled = b.enabled !== undefined ? (b.enabled ? 1 : 0) : (existing ? (existing.enabled ? 1 : 0) : 1);
    return { value: out };
  }
  const activeNow = () => { const today = localDateStr(), rules = allRules(), ev = rules.some((r) => r.enabled && r.kind === 'event') ? eventsNear(today) : []; return { today, rules, ev }; };

  app.get('/api/theme-rules', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { today, rules, ev } = activeNow();
    res.json(rules.map((r) => ({ ...r, active_now: ruleActive(r, today, ev), missing_theme: !themeExists(r.theme) })));
  });
  app.get('/api/theme-rules/status', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const rows = db.prepare(`SELECT s.display_id, s.rule_id, s.suppressed, s.applied_theme, d.name AS display, r.name AS rule FROM theme_rule_state s JOIN displays d ON d.id = s.display_id LEFT JOIN theme_rules r ON r.id = s.rule_id`).all();
    res.json(rows.map((r) => ({ display_id: r.display_id, display: r.display, rule_id: r.rule_id, rule: r.rule, theme: r.applied_theme, left_alone: !!r.suppressed })));
  });
  app.post('/api/theme-rules', (req, res) => {
    if (db.prepare(`SELECT COUNT(*) n FROM theme_rules`).get().n >= MAX_RULES) return res.status(400).json({ error: `That is ${MAX_RULES} rules. Delete one you do not need first.` });
    const r = readRule(req.body, null);
    if (r.error) return res.status(400).json({ error: r.error });
    const v = r.value;
    const info = db.prepare(`INSERT INTO theme_rules (name, kind, start, end, match, days_before, theme, displays, enabled) VALUES (?,?,?,?,?,?,?,?,?)`).run(v.name, v.kind, v.start, v.end, v.match, v.days_before, v.theme, v.displays, v.enabled);
    tick();
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  });
  app.put('/api/theme-rules/:id', (req, res) => {
    const cur = db.prepare(`SELECT * FROM theme_rules WHERE id = ?`).get(req.params.id);
    if (!cur) return res.status(404).json({ error: 'That rule is gone.' });
    const r = readRule(req.body, shape(cur));
    if (r.error) return res.status(400).json({ error: r.error });
    const v = r.value;
    db.prepare(`UPDATE theme_rules SET name=?, kind=?, start=?, end=?, match=?, days_before=?, theme=?, displays=?, enabled=? WHERE id=?`).run(v.name, v.kind, v.start, v.end, v.match, v.days_before, v.theme, v.displays, v.enabled, cur.id);
    tick();
    res.json({ ok: true });
  });
  app.delete('/api/theme-rules/:id', (req, res) => {
    const cur = db.prepare(`SELECT id FROM theme_rules WHERE id = ?`).get(req.params.id);
    if (!cur) return res.status(404).json({ error: 'That rule is gone.' });
    db.prepare(`DELETE FROM theme_rules WHERE id = ?`).run(cur.id);
    tick();                                   // its layouts get what they had before
    res.json({ ok: true });
  });

  if (start) {
    const t = setInterval(() => { try { tick(); } catch (e) { console.error('theme rules:', e.message); } }, Number(process.env.PIAZZA_THEME_RULES_MS) || 60000);
    if (t.unref) t.unref();
    setTimeout(() => { try { tick(); } catch { /* next minute */ } }, 8000).unref();
  }
  return { tick, ruleActive };
};
module.exports.ruleActive = ruleActive;
module.exports.validMD = validMD;
