'use strict';
// Getting there: who drives, when to leave and what to bring for a calendar event (an event made here or one from a subscribed calendar, which itself cannot be
// changed). Kept next to the events, not in them: nothing here is ever sent to Google or iCloud. Covered by test/api/event-plans.test.js.
//   event_plans(event_key, date, ...)   date '' = every time the event happens; a row with a date is for that day only and wins over the other
//   event_packed(event_key, date, item) what was ticked off on that day
// A person is 'p:<profile id>' or 'n:<a name that was typed>'. Leaving is kept as minutes before the start, so it follows an event whose time is changed.
const { isDate, addDays } = require('./event-repeat.js');
const MAX_ITEMS = 12, MAX_LEAVE = 24 * 60;

// The key a plan is kept under. Google gives every day of a repeating event its own id ("abc_20260107T150000Z"): the part before it is the same for all.
const googleDay = /^(ical:g:.+)_\d{8}(T\d{6}Z)?$/;
const planKey = (k) => { const m = googleDay.exec(k); return m ? m[1] : k; };
const keyOf = (e) => planKey(`${e.source === 'ical' ? 'ical' : 'local'}:${e.id}`);
const minutes = (hhmm) => { const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? m[1] * 60 + Number(m[2]) : null; };
const hhmm = (min) => { const m = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const farKm = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

module.exports = function registerEventPlans({ app, db, getSetting, broadcastUpdate, demoCleanText, isSlave, localDateStr, localHHMM, listEvents, geocodeAddress, drivingTime, raiseNotification, translator }) {
  db.exec(`CREATE TABLE IF NOT EXISTS event_plans (
    event_key TEXT NOT NULL, date TEXT NOT NULL DEFAULT '', to_who TEXT DEFAULT '', back_who TEXT DEFAULT '', leave_min INTEGER, bring TEXT DEFAULT '[]',
    updated_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (event_key, date));
    CREATE TABLE IF NOT EXISTS event_packed (event_key TEXT NOT NULL, date TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (event_key, date, item));`);
  // What belongs to days long gone, or to an event that was deleted, goes. (A subscribed event can be missing for a while: its plan is kept for a year.)
  function tidy() {
    const old = addDays(localDateStr(), -60);
    db.prepare(`DELETE FROM event_plans WHERE date != '' AND date < ?`).run(old);
    db.prepare(`DELETE FROM event_packed WHERE date < ?`).run(old);
    for (const t of ['event_plans', 'event_packed']) db.prepare(`DELETE FROM ${t} WHERE event_key LIKE 'local:%' AND CAST(substr(event_key, 7) AS INTEGER) NOT IN (SELECT id FROM events)`).run();
    for (const { event_key: k } of db.prepare(`SELECT DISTINCT event_key FROM event_plans WHERE event_key LIKE 'ical:%' AND updated_at < datetime('now', '-365 days')`).all()) {
      const uid = k.slice(5);
      if (!db.prepare(`SELECT 1 FROM ical_events WHERE uid = ? OR substr(uid, 1, ?) = ? LIMIT 1`).get(uid, uid.length + 1, uid + '_')) db.prepare(`DELETE FROM event_plans WHERE event_key = ?`).run(k);
    }
  }
  const tidyUp = () => { if (!isSlave()) try { tidy(); } catch (e) { console.error('event plans: tidy failed:', e.message); } };
  setTimeout(tidyUp, 60 * 1000).unref(); setInterval(tidyUp, 24 * 3600 * 1000).unref();

  const list = (json) => { try { const a = JSON.parse(json); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch { return []; } };
  const profiles = () => new Map(db.prepare(`SELECT id, name, color FROM profiles`).all().map((p) => [`p:${p.id}`, p]));
  const nameOf = (who, people) => (!who ? '' : who.startsWith('n:') ? who.slice(2) : (people.get(who) || { name: '' }).name);

  // Puts `plan` on every event that has one. The names are filled in here, so no page needs to look them up.
  function attach(events) {
    const rows = db.prepare(`SELECT * FROM event_plans`).all();
    if (!rows.length) return events;
    const at = new Map(rows.map((r) => [`${r.event_key}|${r.date}`, r])), people = profiles();
    const packed = new Set(db.prepare(`SELECT event_key, date, item FROM event_packed`).all().map((r) => `${r.event_key}|${r.date}|${r.item}`));
    for (const e of events) {
      const k = keyOf(e), r = at.get(`${k}|${e.date}`) || at.get(`${k}|`);
      if (!r) continue;
      const to = nameOf(r.to_who, people), back = nameOf(r.back_who, people), start = minutes(e.start_time), leave = start !== null && r.leave_min ? r.leave_min : null;
      const bring = list(r.bring).map((t) => ({ t, done: packed.has(`${k}|${e.date}|${t}`) }));
      if (!to && !back && leave === null && !bring.length) continue;
      e.plan = { to, back, leave_min: leave, leave_at: leave === null ? null : hhmm(start - leave), bring };
    }
    return events;
  }

  // ── the form ──
  const badKey = (k) => typeof k !== 'string' || !/^(local:\d+|ical:[^\n]{1,600})$/.test(k);
  const person = (v) => {
    const s = String(v || '');
    if (/^p:\d+$/.test(s)) return db.prepare(`SELECT 1 FROM profiles WHERE id = ?`).get(Number(s.slice(2))) ? s : '';
    const name = s.startsWith('n:') ? demoCleanText(s.slice(2).replace(/\s+/g, ' ').trim(), 40) : '';
    return name ? 'n:' + name : '';
  };
  const items = (v) => {
    const seen = new Set(), out = [];
    for (const x of Array.isArray(v) ? v : []) {
      const t = demoCleanText(String(x == null ? '' : x).replace(/\s+/g, ' ').trim(), 60);
      if (t && !seen.has(t.toLowerCase()) && out.length < MAX_ITEMS) { seen.add(t.toLowerCase()); out.push(t); }
    }
    return out;
  };
  const rowAt = (k, date) => db.prepare(`SELECT * FROM event_plans WHERE event_key = ? AND date = ?`).get(k, date);
  const shape = (r) => (r ? { to: r.to_who || '', back: r.back_who || '', leave_min: r.leave_min || null, bring: list(r.bring) } : null);
  function repeats(key) {
    if (key.startsWith('local:')) { const e = db.prepare(`SELECT repeat_rule FROM events WHERE id = ?`).get(Number(key.slice(6))); return !!(e && e.repeat_rule); }
    return googleDay.test(key) || db.prepare(`SELECT COUNT(DISTINCT date) n FROM ical_events WHERE uid = ?`).get(key.slice(5)).n > 1;
  }
  // Everything the form needs: what is planned for this day and for every time, and who can be chosen (the profiles, and names typed before).
  app.get('/api/event-plans/form', (req, res) => {
    const key = req.query.key, date = req.query.date;
    if (badKey(key) || !isDate(date)) return res.status(400).json({ error: 'key and date are required' });
    const k = planKey(key), names = new Set();
    for (const r of db.prepare(`SELECT to_who, back_who FROM event_plans ORDER BY updated_at DESC`).all()) for (const w of [r.to_who, r.back_who]) if (w && w.startsWith('n:') && names.size < 6) names.add(w.slice(2));
    res.json({ repeats: repeats(key), day: shape(rowAt(k, date)), every: shape(rowAt(k, '')), people: [...profiles()].map(([id, p]) => ({ id, name: p.name, color: p.color })), names: [...names] });
  });
  // scope 'one' = that day only, anything else = every time the event happens. An empty plan removes it; for one day of a repeating event it means "nothing on this day".
  app.put('/api/event-plans', (req, res) => {
    const b = req.body || {};
    if (badKey(b.event_key) || !isDate(b.date)) return res.status(400).json({ error: 'event_key and date are required' });
    const key = planKey(b.event_key), one = b.scope === 'one' && repeats(b.event_key), leave = Math.round(Number(b.leave_min));
    if (key.startsWith('local:') && !db.prepare(`SELECT 1 FROM events WHERE id = ?`).get(Number(key.slice(6)))) return res.status(404).json({ error: 'Event not found' });
    const row = { to: person(b.to), back: person(b.back), leave: leave > 0 && leave <= MAX_LEAVE ? leave : null, bring: items(b.bring) };
    const empty = !row.to && !row.back && !row.leave && !row.bring.length;
    db.transaction(() => {
      const drop = (d) => db.prepare(`DELETE FROM event_plans WHERE event_key = ? AND date = ?`).run(key, d);
      if (!one) drop(b.date);                                                      // "every time" covers the day that is open too
      if (empty && !(one && rowAt(key, ''))) return drop(one ? b.date : '');
      db.prepare(`INSERT OR REPLACE INTO event_plans (event_key, date, to_who, back_who, leave_min, bring) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(key, one ? b.date : '', row.to, row.back, row.leave, JSON.stringify(row.bring));
    })();
    broadcastUpdate('events');
    res.json({ ok: true });
  });
  app.post('/api/event-plans/tick', (req, res) => {
    const { event_key: key, date, item, on } = req.body || {};
    if (badKey(key) || !isDate(date) || typeof item !== 'string') return res.status(400).json({ error: 'event_key, date and item are required' });
    const k = planKey(key), r = rowAt(k, date) || rowAt(k, '');
    if (!r || !list(r.bring).includes(item)) return res.status(404).json({ error: 'That is not on the list any more.' });
    if (on) db.prepare(`INSERT OR IGNORE INTO event_packed (event_key, date, item) VALUES (?, ?, ?)`).run(k, date, item);
    else db.prepare(`DELETE FROM event_packed WHERE event_key = ? AND date = ? AND item = ?`).run(k, date, item);
    broadcastUpdate('events');
    res.json({ ok: true });
  });
  // How long the drive from home takes. Only when somebody asks for it in the form: the event's place goes to the same map service as the Travel Time widget.
  app.get('/api/event-plans/drive', async (req, res) => {
    const place = String(req.query.place || '').replace(/\s+/g, ' ').trim().slice(0, 300), home = { lat: parseFloat(getSetting('weather_lat')), lon: parseFloat(getSetting('weather_lon')) };
    if (!place) return res.status(400).json({ error: 'This event has no place yet.' });
    if (!Number.isFinite(home.lat) || !Number.isFinite(home.lon)) return res.status(409).json({ error: 'Set your location first, in Settings under Weather.' });
    // "Main Gym, 12 Elm St, Springfield": when the map does not know the whole of it, the part after the name often is an address it knows
    const parts = place.split(','), tries = [place, parts.slice(1).join(',').trim()].filter((t, i) => t && (i === 0 || /\d/.test(t) || parts.length > 2));
    let there = null, down = false;
    for (const t of tries) {
      try { const g = await geocodeAddress(t); if (farKm(home, g) <= 300) { there = g; break; } } catch (e) { if (!/^Could not find/.test(e.message)) down = true; }
    }
    if (!there) return res.status(down ? 502 : 404).json({ error: down ? 'The map service did not answer. Try again later, or choose the time yourself.' : 'That place was not found near you. Choose the time yourself.' });
    try {
      const drive = Math.max(1, (await drivingTime(home, there)).durationMin);
      res.json({ drive, leave_min: Math.ceil((drive + 5) / 5) * 5 });                // five minutes to spare, in steps of five
    } catch { res.status(502).json({ error: 'The map service did not answer. Try again later, or choose the time yourself.' }); }
  });

  // ── an event made here was changed or deleted (src/events-api.js) ──
  const localKey = (id) => `local:${id}`;
  const shift = (key, toKey, by, from) => {                                       // the plans and ticks for single days (from `from` on) go along, `by` days later
    for (const [t, cols] of [['event_plans', 'to_who, back_who, leave_min, bring'], ['event_packed', 'item']]) {
      const rows = db.prepare(`SELECT date, ${cols} FROM ${t} WHERE event_key = ? AND date != '' AND date >= ?`).all(key, from || '');
      db.prepare(`DELETE FROM ${t} WHERE event_key = ? AND date != '' AND date >= ?`).run(key, from || '');
      for (const { date, ...r } of rows) { const c = Object.keys(r); db.prepare(`INSERT OR REPLACE INTO ${t} (event_key, date, ${c.join(', ')}) VALUES (?, ?, ${c.map(() => '?').join(', ')})`).run(toKey, addDays(date, by), ...c.map((x) => r[x])); }
    }
  };
  const copy = (row, toKey) => row && db.prepare(`INSERT OR REPLACE INTO event_plans (event_key, date, to_who, back_who, leave_min, bring) VALUES (?, '', ?, ?, ?, ?)`).run(toKey, row.to_who, row.back_who, row.leave_min, row.bring);
  function eventChanged({ id, newId, scope, day, moved }) {
    const key = localKey(id), to = localKey(newId);
    if (scope === 'one') {                                                        // that day is an event of its own now
      copy(rowAt(key, day) || rowAt(key, ''), to);
      db.prepare(`DELETE FROM event_plans WHERE event_key = ? AND date = ?`).run(key, day);
      db.prepare(`UPDATE event_packed SET event_key = ?, date = ? WHERE event_key = ? AND date = ?`).run(to, addDays(day, moved), key, day);
    } else if (scope === 'later') { copy(rowAt(key, ''), to); shift(key, to, moved, day); } else if (moved) shift(key, key, moved);
  }
  function eventDeleted(id, scope, day) {
    for (const t of ['event_plans', 'event_packed']) {
      if (scope === 'one') db.prepare(`DELETE FROM ${t} WHERE event_key = ? AND date = ?`).run(localKey(id), day);
      else if (scope === 'later') db.prepare(`DELETE FROM ${t} WHERE event_key = ? AND date >= ?`).run(localKey(id), day);
      else db.prepare(`DELETE FROM ${t} WHERE event_key = ?`).run(localKey(id));
    }
  }

  // ── in words, for the daily email and the phones ──
  function words(plan, T) {
    const out = [];
    if (plan.leave_at) out.push(T('Leave at {time}', { time: T.time(plan.leave_at) }));
    if (plan.to && plan.to === plan.back) out.push(T('{name} drives', { name: plan.to }));
    else { if (plan.to) out.push(T('{name} drives there', { name: plan.to })); if (plan.back) out.push(T('{name} drives back', { name: plan.back })); }
    const left = plan.bring.filter((b) => !b.done).map((b) => b.t);
    if (left.length) out.push(T('Bring: {items}', { items: left.join(', ') }));
    return out;
  }
  // "Leave in 10 minutes" on the phones (the wall shows its own popup, public/js/display/22-appointment-alert.js), once per event and day.
  const told = new Set();
  function tick() {
    const lead = getSetting('leave_alert_min');
    if (isSlave() || lead === '' || !db.prepare(`SELECT 1 FROM event_plans WHERE leave_min > 0 LIMIT 1`).get()) return;
    const today = localDateStr(), at = (d, m) => Date.parse(d + 'T00:00:00Z') / 60000 + m, now = at(today, minutes(localHHMM()));
    for (const e of listEvents(today, addDays(today, 1))) {
      if (!e.plan || !e.plan.leave_min) continue;
      const leave = at(e.date, minutes(e.start_time)) - e.plan.leave_min, k = `${keyOf(e)}|${e.date}|${leave}`;
      if (now < leave - Number(lead) || now > leave + 1 || told.has(k)) continue;
      told.add(k); if (told.size > 500) told.delete(told.values().next().value);
      const T = translator(), n = leave - now;
      raiseNotification({ kind: 'leave', key: 'leave:' + k, title: n > 0 ? T('Leave in {n} min', { n }) : T('Time to leave'), body: [e.title, ...words({ ...e.plan, leave_at: null }, T)].join(' · '), screen: false });
    }
  }
  setInterval(() => { try { tick(); } catch (e) { console.error('event plans: alert failed:', e.message); } }, Number(process.env.PIAZZA_PLAN_TICK_MS) || 20000).unref();
  return { attach, words, eventChanged, eventDeleted };
};
module.exports.planKey = planKey;
