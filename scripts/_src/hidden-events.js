'use strict';
// Hidden events: hide one occurrence of an event (or its whole series) on the displays, and show it again.
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api/hidden-events.test.js.
// Google gives every day of a repeating event its own id; a hidden series is kept under the part they share (planKey), so it hides all of them. Rows from before that, under the
// id of one day, keep hiding just that day.
const { planKey } = require('./event-plans');
module.exports = function registerHiddenEvents({ app, db, broadcastUpdate }) {
  function forget(key) {      // every row of this event, whichever of its days it was hidden on
    const drop = db.prepare(`DELETE FROM hidden_events WHERE event_key = ?`), all = planKey(key);
    for (const { event_key: k } of db.prepare(`SELECT DISTINCT event_key FROM hidden_events`).all()) if (planKey(k) === all) drop.run(k);
  }
  app.get('/api/hidden-events', (req, res) => {
    res.json(db.prepare(`SELECT * FROM hidden_events ORDER BY created_at DESC`).all());
  });
  app.post('/api/hidden-events', (req, res) => {
    const { event_key, scope, date, title } = req.body || {};
    if (!event_key) return res.status(400).json({ error: 'event_key required' });
    const sc = scope === 'series' ? 'series' : 'occurrence';
    // For a series hide, store a single row with date = '' (PK-safe sentinel) and
    // clear any per-occurrence hides for that key to avoid redundancy.
    if (sc === 'series') {
      forget(event_key);
      db.prepare(`INSERT OR REPLACE INTO hidden_events (event_key, scope, date, title) VALUES (?, 'series', '', ?)`)
        .run(planKey(event_key), title || '');
    } else {
      db.prepare(`INSERT OR REPLACE INTO hidden_events (event_key, scope, date, title) VALUES (?, 'occurrence', ?, ?)`)
        .run(event_key, date || '', title || '');
    }
    broadcastUpdate('events');
    res.json({ ok: true });
  });
  app.delete('/api/hidden-events', (req, res) => {
    // Unhide: remove by event_key (+ optional date for a single occurrence).
    const { event_key, date } = req.body || {};
    if (!event_key) return res.status(400).json({ error: 'event_key required' });
    if (date !== undefined && date !== null) {
      db.prepare(`DELETE FROM hidden_events WHERE event_key = ? AND date = ?`).run(event_key, date);
    } else {
      forget(event_key);
    }
    broadcastUpdate('events');
    res.json({ ok: true });
  });
};
