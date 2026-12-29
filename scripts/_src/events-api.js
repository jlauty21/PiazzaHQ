'use strict';
// Calendar events API: the combined event list (local + calendar feeds, with hidden/opacity handling), the manage list, and create / edit / delete (with the CalDAV and Google push).
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api/crud.test.js.
const { isDate, addDays, daysBetween, parseRule, ruleText, cleanRule, occurrences, expandEvent, exceptDays, isOccurrence } = require('./event-repeat.js');
const { planKey } = require('./event-plans');
module.exports = function registerEventsApi({ app, demoCleanText, db, localDateStr, broadcastUpdate, pushLocalEventToCalDAV, deleteEventFromCalDAV, pushLocalEventToGoogle, deleteEventFromGoogle, plans }) {
  // Resolves each iCal-sourced event's color_opacity to its EFFECTIVE value —
  // the master default (feed_default_opacity) for any feed that hasn't opted
  // out via its own use_global_opacity=0, or that feed's own color_opacity
  // otherwise. Called once on every events response so the client
  // (eventPillColor() in display.html) only ever has to reason about ONE
  // already-correct opacity per event — it never needs to know this master-
  // default/per-feed tier exists at all, same idea as eventPillColor() itself
  // hiding the per-widget-override tier from every OTHER part of the app.
  // Mutates events in place (this app's established convention — see
  // mergeEvents() and friends) and strips use_global_opacity before
  // returning, since it's an internal resolution detail the client has no
  // use for once this has already run.
  function resolveEventOpacity(events) {
    const masterRow = db.prepare(`SELECT value FROM settings WHERE key = 'feed_default_opacity'`).get();
    let master = masterRow ? parseInt(masterRow.value, 10) : 100;
    if (Number.isNaN(master)) master = 100;
    events.forEach(e => {
      if (e.source === 'ical' && e.use_global_opacity) e.color_opacity = master;
      delete e.use_global_opacity;
    });
    return events;
  }

  // The events made in the app, with a repeating one as one row per day it falls on (see src/event-repeat.js). Without an end the list stops 400 days
  // from today (or from the start asked for), because a series has none.
  function localEvents(from, to) {
    const today = localDateStr(), end = to || addDays(isDate(from) && from > today ? from : today, 400);
    const rows = db.prepare(`SELECT *, 'local' as source FROM events WHERE (? IS NULL OR date <= ?) AND (? IS NULL OR repeat_rule IS NOT NULL OR COALESCE(end_date, date) >= ?)`)
      .all(to || null, to || null, from || null, from || null);
    const out = [];
    for (const e of rows) { if (e.repeat_rule && isDate(end)) out.push(...expandEvent(e, isDate(from) ? from : e.date, end)); else out.push(e); }
    return out.sort((a, b) => (a.date === b.date ? ((a.start_time || '') < (b.start_time || '') ? -1 : (a.start_time || '') > (b.start_time || '') ? 1 : a.id - b.id) : a.date < b.date ? -1 : 1));
  }

  // The combined list, as a function so the automation agenda (src/automation-api.js) reads exactly what the wall and the app read, hidden events included.
  function listEvents(from, to) {
    // Local events — an event "overlaps" the [from, to] window if its span
    // (date .. end_date-or-date) intersects that window at all.
    const own = localEvents(from, from && to ? to : undefined);

    // iCal events (join with feed for color + enabled flag). The raw location and
    // the feed's show_location flag both go out; the display resolves visibility
    // (feed default -> per-widget master toggle -> per-widget-per-feed override),
    // exactly like the per-feed opacity override already works.
    let icalQuery = `
    SELECT ie.uid as id, ie.title, ie.date, ie.end_date, ie.start_time, ie.end_time, ie.notes,
           ie.location as location, f.show_location as show_location,
           f.id as feed_id, f.color, f.color_opacity, f.use_global_opacity, f.color_timed, f.name as feed_name, 'ical' as source
    FROM ical_events ie
    JOIN ical_feeds f ON f.id = ie.feed_id
    WHERE f.enabled = 1
  `;
    const icalParams = [];
    if (from && to) {
      icalQuery += ` AND ie.date <= ? AND COALESCE(ie.end_date, ie.date) >= ?`;
      icalParams.push(to, from);
    } else if (from) {
      icalQuery += ` AND COALESCE(ie.end_date, ie.date) >= ?`;
      icalParams.push(from);
    }
    icalQuery += ` ORDER BY ie.date ASC, ie.start_time ASC`;
    const icalEvents = db.prepare(icalQuery).all(...icalParams);

    // Merge and sort
    const all = resolveEventOpacity([...own, ...icalEvents]).sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (!a.start_time) return -1;
      if (!b.start_time) return 1;
      return a.start_time < b.start_time ? -1 : 1;
    });

    // Drop anything the user has hidden. Series hides remove every occurrence of that
    // event key; occurrence hides remove only the matching date.
    const hidden = db.prepare(`SELECT event_key, scope, date FROM hidden_events`).all();
    if (hidden.length) {
      const seriesHidden = new Set(hidden.filter(h => h.scope === 'series').map(h => h.event_key));
      const occHidden = new Set(hidden.filter(h => h.scope !== 'series').map(h => `${h.event_key}|${h.date}`));
      const keyOf = (e) => e.source === 'ical' ? `ical:${e.id}` : `local:${e.id}`;
      const visible = all.filter(e => {
        const k = keyOf(e);
        if (seriesHidden.has(k) || seriesHidden.has(planKey(k))) return false;
        if (occHidden.has(`${k}|${e.date}`)) return false;
        return true;
      });
      return plans.attach(visible);
    }
    return plans.attach(all);
  }
  app.get('/api/events', (req, res) => {
    const { from, to } = req.query;
    res.json(listEvents(from, to));
  });

  // each annotated with its hidden state and a stable key, so the Events tab can
  // search and toggle visibility. Defaults to a forward-looking window.
  app.get('/api/events-manage', (req, res) => {
    const _today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
    const from = req.query.from || _today;
    const to = req.query.to || (() => { const d = new Date(); d.setDate(d.getDate() + 365); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();

    const own = localEvents(from, to);
    const icalEvents = db.prepare(`
    SELECT ie.uid as id, ie.title, ie.date, ie.end_date, ie.start_time, ie.end_time, ie.notes,
           ie.location as location, f.show_location as show_location,
           f.id as feed_id, f.color, f.color_opacity, f.use_global_opacity, f.name as feed_name, 'ical' as source
    FROM ical_events ie JOIN ical_feeds f ON f.id = ie.feed_id
    WHERE f.enabled = 1 AND ie.date <= ? AND COALESCE(ie.end_date, ie.date) >= ?
    ORDER BY ie.date ASC, ie.start_time ASC
  `).all(to, from);

    const hidden = db.prepare(`SELECT event_key, scope, date FROM hidden_events`).all();
    const seriesHidden = new Set(hidden.filter(h => h.scope === 'series').map(h => h.event_key));
    const occHidden = new Set(hidden.filter(h => h.scope !== 'series').map(h => `${h.event_key}|${h.date}`));

    const annotate = (e) => {
      const key = e.source === 'ical' ? `ical:${e.id}` : `local:${e.id}`;
      const isSeries = seriesHidden.has(key) || seriesHidden.has(planKey(key));
      const isOcc = occHidden.has(`${key}|${e.date}`);
      return { ...e, event_key: key, hidden_series: isSeries, hidden_occurrence: isOcc,
               recurring: e.source === 'ical' || !!e.repeat_rule };
    };
    const all = resolveEventOpacity([...own, ...icalEvents]).map(annotate).sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (!a.start_time) return -1;
      if (!b.start_time) return 1;
      return a.start_time < b.start_time ? -1 : 1;
    });
    res.json(plans.attach(all));
  });

  // POST /api/events
  // Coerce a client-supplied owner_profile_id to a positive integer or null. Any
  // junk (0, negative, non-numeric, absent) becomes null = unassigned — we don't
  // verify the profile row exists here; a stale id just renders with the default
  // color, same as null, and a real orphan is cleaned up on profile delete.
  function coerceOwnerProfileId(v) {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  app.post('/api/events', (req, res) => {
    let { title, date, end_date, start_time, end_time, color, notes, location, target_calendar, owner_profile_id } = req.body;
    if (!title || !date) {
      return res.status(400).json({ error: 'title and date are required' });
    }
    title = demoCleanText(title, 120);
    notes = demoCleanText(notes, 500);
    location = demoCleanText(location, 300);
    // Normalize: an end_date equal to or before the start date just means "single day"
    let normalizedEndDate = (end_date && end_date > date) ? end_date : null;
    // Repeats: a rule in the calendar standard's words ("FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270601"). The first day moves to one the rule falls on.
    let rule = null;
    if (req.body.repeat_rule) {
      const c = cleanRule(req.body.repeat_rule, date);
      if (!c) return res.status(400).json({ error: BAD_RULE });
      if (normalizedEndDate) normalizedEndDate = addDays(c.date, daysBetween(date, normalizedEndDate));
      rule = c.rule; date = c.date;
    }
    // 'local' | 'google' | 'caldav:<url>' — where this one event should be
    // pushed. Anything unrecognized (or absent) is stored as NULL = the
    // legacy "push to whatever's enabled" default.
    const tc = (typeof target_calendar === 'string' && /^(local|google|caldav:.+)$/.test(target_calendar)) ? target_calendar : null;
    const ownerId = coerceOwnerProfileId(owner_profile_id);
    const result = db.prepare(`
    INSERT INTO events (title, date, end_date, start_time, end_time, color, notes, location, target_calendar, owner_profile_id, repeat_rule)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(title, date, normalizedEndDate, start_time || null, end_time || null, color || '#4A90D9', notes || '', location || '', tc, ownerId, rule);
    const event = db.prepare(`SELECT * FROM events WHERE id = ?`).get(result.lastInsertRowid);
    broadcastUpdate('events');
    res.status(201).json(event);
    pushLocalEventToCalDAV(event); // fire-and-forget; self-swallows all errors, no-ops if iCloud push isn't configured
    pushLocalEventToGoogle(event); // ditto for Google Calendar
  });

  const BAD_RULE = 'That way of repeating is not supported.';
  const byId = (id) => db.prepare(`SELECT * FROM events WHERE id = ?`).get(id);
  const push = (row) => {                                  // both no-op when that calendar is not set up; an edit goes to the same place as before
    if (!row) return;
    pushLocalEventToCalDAV(row); pushLocalEventToGoogle(row);
    // A day changed on its own in Google or iCloud (kept here as 'local', see followSeries): sending the series again removes it there, so it is sent as its own event.
    if (row.repeat_rule && row.target_calendar !== 'local' && (row.google_event_id || row.caldav_url)) {
      for (const day of db.prepare(`SELECT * FROM events WHERE repeat_parent = ? AND target_calendar = 'local'`).all(row.id)) {
        db.prepare(`UPDATE events SET target_calendar = ? WHERE id = ?`).run(row.target_calendar, day.id);
        const d = byId(day.id); pushLocalEventToCalDAV(d); pushLocalEventToGoogle(d);
      }
    }
  };
  const setExcept = (id, days) => db.prepare(`UPDATE events SET repeat_except = ? WHERE id = ?`).run(days.length ? JSON.stringify([...new Set(days)].sort()) : null, id);
  // End a series the day before `day`. Returns the row, or null when nothing of it is left (then the row is gone).
  function endBefore(row, day) {
    const r = parseRule(row.repeat_rule, row.date); r.until = addDays(day, -1);
    const next = { ...row, repeat_rule: ruleText(r) };
    if (!occurrences(next, row.date, r.until).length) { db.prepare(`DELETE FROM events WHERE id = ?`).run(row.id); return null; }
    db.prepare(`UPDATE events SET repeat_rule = ? WHERE id = ?`).run(next.repeat_rule, row.id);
    setExcept(row.id, exceptDays(row).filter((d) => d < day));
    return byId(row.id);
  }
  // Which part of a series a change is about: { scope: 'one' | 'later' | 'all', day } or an error text. Anything that is not a series is always 'all'.
  function whichPart(row, day, scope) {
    if (!row.repeat_rule || !day) return { scope: 'all', day: null };
    if (!isOccurrence(row, day)) return { error: 'That day is not part of this event any more. Reload the calendar and try again.' };
    if (scope === 'one') return { scope: 'one', day };
    if (scope === 'later' && day !== row.date) return { scope: 'later', day };
    return { scope: 'all', day };
  }

  // PUT /api/events/:id
  // For a repeating event the body can say which day was open (`occurrence`) and what to change: `scope` 'one', 'later' (that day and after) or 'all'.
  // `date` is then the new day of THAT occurrence. repeat_rule '' stops the repeating.
  app.put('/api/events/:id', (req, res) => {
    let { title, date, end_date, start_time, end_time, color, notes, location, owner_profile_id, repeat_rule } = req.body;
    const existing = byId(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Event not found' });
    if (title !== undefined) title = demoCleanText(title, 120);
    if (notes !== undefined) notes = demoCleanText(notes, 500);
    if (location !== undefined) location = demoCleanText(location, 300);

    const part = whichPart(existing, req.body.occurrence, req.body.scope);
    if (part.error) return res.status(409).json({ error: part.error });
    const from = part.day || existing.date;                                              // the day the person was looking at
    const span = existing.end_date && existing.end_date > existing.date ? daysBetween(existing.date, existing.end_date) : 0;
    const finalDate = date ?? from;
    let finalEndDate = end_date !== undefined ? end_date : (existing.repeat_rule ? (span ? addDays(finalDate, span) : null) : existing.end_date);
    if (finalEndDate && finalEndDate <= finalDate) finalEndDate = null;
    const next = {
      title: title ?? existing.title, date: finalDate, end_date: finalEndDate,
      start_time: start_time !== undefined ? start_time : existing.start_time,
      end_time: end_time !== undefined ? end_time : existing.end_time,
      color: color ?? existing.color, notes: notes ?? existing.notes,
      location: location !== undefined ? location : existing.location,
      owner_profile_id: owner_profile_id !== undefined ? coerceOwnerProfileId(owner_profile_id) : existing.owner_profile_id,
      repeat_rule: null, repeat_except: null,
    };
    const wanted = part.scope === 'one' ? '' : repeat_rule !== undefined ? (repeat_rule || '') : (existing.repeat_rule || '');
    const moved = isDate(finalDate) && isDate(from) ? daysBetween(from, finalDate) : 0;
    const keepDays = (days) => days.map((d) => addDays(d, moved));
    const nextSpan = finalEndDate ? daysBetween(finalDate, finalEndDate) : 0;
    if (wanted) {
      // "All of them": the whole series moves by as many days as this one was moved.
      const c = cleanRule(wanted, part.scope === 'all' && existing.repeat_rule ? addDays(existing.date, moved) : finalDate);
      if (!c) return res.status(400).json({ error: BAD_RULE });
      next.repeat_rule = c.rule; next.date = c.date; next.end_date = nextSpan ? addDays(c.date, nextSpan) : null;
      const left = keepDays(exceptDays(existing).filter((d) => part.scope === 'all' || d >= part.day));
      next.repeat_except = left.length ? JSON.stringify(left) : null;
    }
    const cols = Object.keys(next);
    const update = (id) => db.prepare(`UPDATE events SET ${cols.map((k) => k + '=?').join(', ')} WHERE id=?`).run(...cols.map((k) => next[k]), id);
    const insert = (more) => {
      const row = { ...next, target_calendar: existing.target_calendar, ...more }, k = Object.keys(row);
      return db.prepare(`INSERT INTO events (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => row[x])).lastInsertRowid;
    };
    let shown, old = null, gone = null;
    db.transaction(() => {
      if (part.scope === 'one') {
        setExcept(existing.id, [...exceptDays(existing), part.day]);
        shown = insert({ repeat_parent: existing.id, repeat_on: part.day }); old = byId(existing.id);
      } else if (part.scope === 'later') {
        shown = insert({});
        db.prepare(`UPDATE events SET repeat_parent = ? WHERE repeat_parent = ? AND repeat_on >= ?`).run(shown, existing.id, part.day);
        old = endBefore(existing, part.day); if (!old) gone = existing;
      } else { update(existing.id); shown = existing.id; }
      plans.eventChanged({ id: existing.id, newId: shown, scope: part.scope, day: part.day, moved });
    })();
    broadcastUpdate('events');
    const updated = byId(shown);
    res.json(updated);
    if (gone) removeCopies([gone]);
    if (old) push(old);
    push(updated);
  });

  const removing = new Map();                              // event id -> the removal of its Google / iCloud copy, while that is going on
  function removeCopies(rows) {                            // fire-and-forget; each no-ops if this event was never pushed there
    for (const row of rows) {
      const p = Promise.all([deleteEventFromCalDAV(row), deleteEventFromGoogle(row)]).catch(() => {}).then(() => { if (removing.get(row.id) === p) removing.delete(row.id); });
      removing.set(row.id, p);
    }
  }
  // DELETE /api/events/:id   (a repeating one: ?occurrence=2027-03-09&scope=one | later | all)
  app.delete('/api/events/:id', (req, res) => {
    const existing = byId(req.params.id);                  // read BEFORE the delete: the copies elsewhere are found through it
    if (!existing) return res.status(404).json({ error: 'Event not found' });
    const part = whichPart(existing, req.query.occurrence, req.query.scope);
    if (part.error) return res.status(409).json({ error: part.error });
    let left = null; const gone = [];
    const drop = (row) => { gone.push(row); db.prepare(`DELETE FROM events WHERE id = ?`).run(row.id); plans.eventDeleted(row.id); };
    db.transaction(() => {
      if (part.scope === 'one') {
        const next = { ...existing, repeat_except: JSON.stringify([...exceptDays(existing), part.day]) }, r = parseRule(existing.repeat_rule, existing.date);
        if (r.until && !occurrences(next, existing.date, r.until).length) drop(existing);                   // that was the last one
        else { setExcept(existing.id, [...exceptDays(existing), part.day]); left = byId(existing.id); plans.eventDeleted(existing.id, 'one', part.day); }
        return;
      }
      // the days that were changed on their own go with their series
      db.prepare(`SELECT * FROM events WHERE repeat_parent = ? AND (? IS NULL OR repeat_on >= ?)`).all(existing.id, part.scope === 'later' ? part.day : null, part.day).forEach(drop);
      if (part.scope === 'later') { left = endBefore(existing, part.day); plans.eventDeleted(existing.id, left ? 'later' : 'all', part.day); if (!left) gone.push(existing); } else drop(existing);
    })();
    broadcastUpdate('events');
    res.json({ ok: true });
    removeCopies(gone);
    if (left) push(left);
  });
  // An undone delete: send the event to its calendar again, but only after the copy there is gone (the two would cross otherwise).
  async function eventRestored(id) {
    await removing.get(id);
    push(byId(id));
  }
  return { coerceOwnerProfileId, listEvents, localEvents, eventRestored };
};
