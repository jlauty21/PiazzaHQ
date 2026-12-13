'use strict';
// Home automation surface, the part Home Assistant (or any curl-capable tool) uses to read from and talk to Piazza HQ, all under the automation token:
//   POST /api/automation/notify         put a message on the wall (and optionally on phones); a tag replaces or clears an earlier one
//   POST /api/automation/notify/clear   take a tagged message down
//   GET  /api/automation/status         this device, its screens (online, version, which display they show) and the displays
//   GET  /api/automation/agenda         the event on now, the next event, today's events, and the reminders scheduled today
//   GET  /api/automation/events         the combined event list for a date range (what the wall reads), for a calendar entity
//   POST /api/automation/show           pop a camera or a photo up on the wall for a while (every screen on this device, or one by name)
// Also exported for the Home Assistant rules (src/ha-alerts.js): showPopup(), and holdLayout()/releaseLayout() which put this device's screens on another display while a condition holds.
// The token allowlist for these routes lives in server.js (AUTOMATION_CONTROL_ROUTES). Covered by test/api/automation-api.test.js.
module.exports = function registerAutomationApi({ app, db, APP_VERSION, DEVICE_ID, SCREEN_ONLINE_MS, localDateStr, localHHMM, listEvents, reminderOccursOnDateServer, raiseNotification, clearNotification, sendScreenCommand, getSetting, setSetting }) {
  const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const cleanTag = (v) => String(v == null ? '' : v).replace(/[^\w.-]/g, '').slice(0, 40);
  const DEFAULT_SECONDS = 120;          // an automation that forgets to clear its message must not leave it up for days
  const MAX_SECONDS = 24 * 3600;
  const timers = new Map();             // notification key -> the timer that takes it down

  function dropTimer(key) { const t = timers.get(key); if (t) { clearTimeout(t); timers.delete(key); } }

  app.post('/api/automation/notify', (req, res) => {
    const b = req.body || {};
    const message = clean(b.message, 300);
    if (!message) return res.status(400).json({ error: 'message is required' });
    const title = clean(b.title, 80) || 'Home';
    const tag = cleanTag(b.tag);
    const key = 'automation:' + (tag || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    let seconds = b.seconds == null ? DEFAULT_SECONDS : Number(b.seconds);
    if (!Number.isFinite(seconds) || seconds < 0) seconds = DEFAULT_SECONDS;
    seconds = Math.min(MAX_SECONDS, Math.round(seconds));   // 0 = stays until someone dismisses it
    raiseNotification({ kind: 'automation', key, title, body: message, screen: true, phone: b.phone === true });
    dropTimer(key);
    if (seconds > 0) {
      const t = setTimeout(() => { timers.delete(key); clearNotification(key); }, seconds * 1000);
      if (t.unref) t.unref();
      timers.set(key, t);
    }
    res.json({ ok: true, key, seconds });
  });

  app.post('/api/automation/notify/clear', (req, res) => {
    const tag = cleanTag((req.body || {}).tag);
    if (!tag) return res.status(400).json({ error: 'tag is required' });
    const key = 'automation:' + tag;
    dropTimer(key);
    clearNotification(key);
    res.json({ ok: true });
  });

  app.get('/api/automation/status', (req, res) => {
    const now = Date.now();
    const displays = db.prepare(`SELECT slug, name FROM displays ORDER BY sort_order ASC, id ASC`).all();
    const nameOf = new Map(displays.map((d) => [d.slug, d.name]));
    const screens = db.prepare(`SELECT * FROM screens ORDER BY created_at ASC`).all().map((s) => ({
      device_id: s.device_id,
      name: s.name || s.device_id,
      online: (now - (s.last_seen || 0)) < SCREEN_ONLINE_MS,
      last_seen: s.last_seen || 0,
      version: s.screen_version || '',
      display_slug: s.assigned_display_slug || '',
      display_name: nameOf.get(s.assigned_display_slug) || '',
      ambient_mode: s.ambient_mode || '',
      presentation_mode: s.presentation_mode || '',
      tv_control: !!s.tv_control_type,
      is_remote: !!s.is_remote,
    }));
    res.json({ host: { version: APP_VERSION, device_id: DEVICE_ID }, screens, displays });
  });

  const dayPlus = (dateStr, n) => { const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const shape = (e) => ({
    title: e.title || '', date: e.date, end_date: e.end_date || e.date,
    start_time: e.start_time || '', end_time: e.end_time || '', all_day: !e.start_time,
    location: e.location || '',
  });
  const startKey = (e) => `${e.date} ${e.start_time || '00:00'}`;

  app.get('/api/automation/agenda', (req, res) => {
    const today = localDateStr();          // the house's own clock (the app's timezone setting), not the machine's
    const nowHM = localHHMM();
    const nowKey = `${today} ${nowHM}`;
    let list = [];
    try { list = listEvents(today, dayPlus(today, 30)) || []; } catch { list = []; }
    const onToday = list.filter((e) => e.date <= today && (e.end_date || e.date) >= today);
    // on now: a timed event today that has started and not ended (an end-less one counts for its start minute only)
    const current = onToday.find((e) => e.start_time && e.date === today && e.start_time <= nowHM && e.end_time && e.end_time > nowHM) || null;
    // next: the first TIMED event that starts after now; an all-day event only when no timed one is coming
    const upcoming = list.filter((e) => startKey(e) > nowKey && e.date >= today);
    const next = upcoming.find((e) => e.start_time) || upcoming[0] || null;
    let reminders = [];
    try {
      reminders = db.prepare(`SELECT * FROM reminders WHERE active = 1 ORDER BY id ASC`).all()
        .map((r) => ({ ...r, schedule_config: JSON.parse(r.schedule_config) }))
        .filter((r) => { try { return reminderOccursOnDateServer(r, today); } catch { return false; } })
        .map((r) => r.name);
    } catch { reminders = []; }
    res.json({
      date: today,
      now: current ? shape(current) : null,
      next: next ? shape(next) : null,
      today: { count: onToday.length, events: onToday.slice(0, 25).map(shape) },
      reminders: { count: reminders.length, names: reminders.slice(0, 25) },
    });
  });

  // ── popups: a camera or a photo on top of whatever the wall shows, then gone ──
  // Screens that live on this device (the host's own display and any extra browsers on it). Screens on other devices keep their own server and are not reached from here.
  const localScreens = () => {
    const rows = db.prepare(`SELECT device_id, name, assigned_display_slug FROM screens WHERE COALESCE(is_remote, 0) = 0`).all();
    if (!rows.some((r) => r.device_id === DEVICE_ID)) rows.push({ device_id: DEVICE_ID, name: '', assigned_display_slug: '' });
    return rows;
  };
  function findCamera(ref) {
    const r = clean(ref, 120); if (!r) return null;
    const all = db.prepare(`SELECT id, name FROM cameras`).all();
    return all.find((c) => String(c.id) === r) || all.find((c) => String(c.name || '').toLowerCase() === r.toLowerCase()) || null;
  }
  function findPhoto(ref) {
    const r = clean(ref, 200); if (!r) return null;
    const all = db.prepare(`SELECT id, filename, label FROM photos`).all();
    return all.find((p) => String(p.id) === r) || all.find((p) => p.filename === r) || all.find((p) => String(p.label || '').toLowerCase() === r.toLowerCase()) || null;
  }
  // -> { ok, delivered } or { error, status }. delivered = how many screens were told.
  function showPopup(b) {
    b = b || {};
    const seconds = Math.max(5, Math.min(600, Math.round(Number(b.seconds)) || 30));
    const cmd = { seconds, title: clean(b.title, 80) };
    if (b.camera != null && b.camera !== '') {
      const cam = findCamera(b.camera);
      if (!cam) return { status: 404, error: 'No camera called "' + clean(b.camera, 60) + '" is set up in Piazza HQ.' };
      cmd.camera = cam.id; cmd.cameraName = cam.name || '';
    } else if (b.photo != null && b.photo !== '') {
      const p = findPhoto(b.photo);
      if (!p) return { status: 404, error: 'No photo "' + clean(b.photo, 60) + '" in the photo library.' };
      cmd.photoFile = p.filename; if (!cmd.title) cmd.title = clean(p.label, 80);
    } else return { status: 400, error: 'Say what to show: a camera or a photo.' };
    let screens = localScreens();
    const want = clean(b.screen, 80);
    if (want && want.toLowerCase() !== 'all') {
      screens = screens.filter((s) => s.device_id === want || String(s.name || '').toLowerCase() === want.toLowerCase());
      if (!screens.length) return { status: 404, error: 'No screen on this device is called "' + want + '".' };
    }
    let delivered = 0;
    for (const s of screens) { try { if (sendScreenCommand(s.device_id, 'popup', cmd)) delivered++; } catch { /* that screen is not connected */ } }
    return { ok: true, delivered };
  }
  app.post('/api/automation/show', (req, res) => {
    const r = showPopup(req.body);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  });

  // ── layouts: while a rule's condition holds, this device's screens show another display; when the last one lets go they go back to what each was assigned ──
  const holds = new Map();               // rule key -> display slug (the last one to ask wins)
  const OVERRIDE_FLAG = 'ha_layout_override_active';
  function applyHolds() {
    const slugs = [...holds.values()];
    const target = slugs.length ? slugs[slugs.length - 1] : null;
    for (const s of localScreens()) {
      try { sendScreenCommand(s.device_id, 'switch-profile', { display: target != null ? target : (s.assigned_display_slug || '') }); } catch { /* not connected */ }
    }
    try { setSetting(OVERRIDE_FLAG, target != null ? '1' : ''); } catch { /* a convenience */ }
  }
  function holdLayout(key, slug) {
    const s = clean(slug, 80);
    if (!s || !db.prepare(`SELECT 1 FROM displays WHERE slug = ?`).get(s)) return false;
    if (holds.get(key) === s) return true;
    holds.set(key, s); applyHolds(); return true;
  }
  function releaseLayout(key) { if (holds.delete(key)) applyHolds(); }
  // After a restart nothing holds anything: if screens were left on a held display, send them back.
  function settleLayoutAfterBoot() { if (!holds.size && getSetting(OVERRIDE_FLAG) === '1') applyHolds(); }

  app.get('/api/automation/events', (req, res) => {
    const re = /^\d{4}-\d{2}-\d{2}$/;
    const from = String(req.query.from || ''), to = String(req.query.to || '');
    if (!re.test(from) || !re.test(to)) return res.status(400).json({ error: 'from and to are required, as YYYY-MM-DD' });
    let list = [];
    try { list = listEvents(from, to) || []; } catch { list = []; }
    res.json(list.slice(0, 500).map(shape));
  });
  return { showPopup, holdLayout, releaseLayout, settleLayoutAfterBoot };
};
