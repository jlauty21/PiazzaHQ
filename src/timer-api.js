'use strict';
// The Timer widget, controlled from the wall itself (Markus, Dec 2026: "set the time and start it from the widget"). The timer's state is stored on the widget in the layout
// (timerMinutes, timerEndsAt, timerRemainingSec), the same fields the phone app's Start / Pause / Reset buttons write. This route changes just those fields on that one widget and
// tells the screens, so a tap on the wall never has to save the whole layout (which could overwrite an edit made on the phone a moment before).
// POST /api/timers/:widgetId  { action: 'start' | 'pause' | 'resume' | 'reset' | 'adjust', delta?: minutes (adjust) }  ->  { ok, timer: {the widget's timer fields} }
// Covered by test/unit/timer-api.test.js and test/api/timer-api.test.js.
const MIN_MINUTES = 1, MAX_MINUTES = 240, MIN_RUNNING_SEC = 5;

const clampMin = (m) => Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, Math.round(Number(m) || 5)));
const fieldsOf = (w) => ({ timerMinutes: w.timerMinutes, timerEndsAt: w.timerEndsAt || null, timerRemainingSec: typeof w.timerRemainingSec === 'number' ? w.timerRemainingSec : null });

// Pure state change on a timer widget (mutates it). Returns false when the action makes no sense for the state it is in.
function applyTimerAction(w, action, delta, now = Date.now()) {
  const running = !!w.timerEndsAt;
  const paused = !running && typeof w.timerRemainingSec === 'number' && w.timerRemainingSec > 0;
  const minutes = clampMin(w.timerMinutes || 5);
  switch (action) {
    case 'start':
      if (running) return false;
      if (paused) { w.timerEndsAt = new Date(now + w.timerRemainingSec * 1000).toISOString(); w.timerRemainingSec = null; return true; }
      w.timerMinutes = minutes; w.timerEndsAt = new Date(now + minutes * 60000).toISOString(); w.timerRemainingSec = null; return true;
    case 'resume':
      return applyTimerAction(w, 'start', delta, now);
    case 'pause':
      if (!running) return false;
      w.timerRemainingSec = Math.max(0, Math.round((new Date(w.timerEndsAt).getTime() - now) / 1000));
      w.timerEndsAt = null; return true;
    case 'reset':
      w.timerEndsAt = null; w.timerRemainingSec = null; return true;
    case 'adjust': {
      const d = Math.max(-60, Math.min(60, Math.round(Number(delta) || 0)));
      if (!d) return false;
      if (running) {                                         // running: more (or less) time on the clock, never below a few seconds, and not after it has rung
        const left = Math.round((new Date(w.timerEndsAt).getTime() - now) / 1000);
        if (left <= 0) return false;
        w.timerEndsAt = new Date(now + Math.max(MIN_RUNNING_SEC, left + d * 60) * 1000).toISOString(); return true;
      }
      if (paused) { w.timerRemainingSec = Math.max(MIN_RUNNING_SEC, Math.min(MAX_MINUTES * 60, w.timerRemainingSec + d * 60)); return true; }
      w.timerMinutes = clampMin(minutes + d); return true;     // not started: this sets the time it will run for
    }
    default: return null;
  }
}

function register({ app, db, broadcastUpdate }) {
  app.post('/api/timers/:widgetId', (req, res) => {
    const id = String(req.params.widgetId || '');
    const action = String((req.body && req.body.action) || '');
    if (!['start', 'pause', 'resume', 'reset', 'adjust'].includes(action)) return res.status(400).json({ error: 'Unknown action.' });
    try {
      for (const row of db.prepare('SELECT display_id, orientation, widgets FROM layouts').all()) {
        let list; try { list = JSON.parse(row.widgets || '[]'); } catch { continue; }
        const w = Array.isArray(list) ? list.find((x) => x && x.type === 'timer' && String(x.id) === id) : null;
        if (!w) continue;
        const changed = applyTimerAction(w, action, req.body && req.body.delta);
        if (changed) {
          db.prepare('UPDATE layouts SET widgets = ? WHERE display_id = ? AND orientation = ?').run(JSON.stringify(list), row.display_id, row.orientation);
          broadcastUpdate('layout', row.display_id);
        }
        return res.json({ ok: true, changed: !!changed, timer: fieldsOf(w) });
      }
      res.status(404).json({ error: 'No timer widget with that id.' });
    } catch (e) { res.status(500).json({ error: 'Could not change the timer: ' + e.message }); }
  });
}

module.exports = { register, applyTimerAction };
