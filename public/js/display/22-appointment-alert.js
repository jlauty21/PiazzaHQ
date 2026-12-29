// Appointment alert: a popup (and a sound) on the wall a set time before a calendar appointment starts. Set in the app under Settings -> Appointment Alerts:
//   appt_alert_min    '' = off, '0' = at the start, or minutes before (5, 10, 15, 30, 60)
//   appt_alert_sound  chime (default) | bell | beep | none
// Only screens that show a calendar-type widget do it. Each appointment alerts once per screen (remembered for the day), a screen that loads just after the moment still shows it
// for up to a minute, and a tap closes it. An appointment with no start time (all day) never alerts.
const APPT_TYPES = ['minical', 'upcoming', 'today', 'agenda', 'daycard', 'calendar'];
const APPT_SHOW_MS = 60 * 1000;
// Events with a time to leave (js/shared/event-plan.js) also get "Leave in 10 min": leave_alert_min '' = off, else minutes before it is time to leave (10 unless changed).
function leaveAlertDue(events, now, leadMin, doneKeys) {
  const out = [], lead = Number(leadMin) * 60000;
  if (leadMin === '' || !Number.isFinite(lead) || lead < 0) return out;
  for (const e of events || []) {
    if (!e || !e.start_time || !e.plan || !e.plan.leave_min) continue;
    const start = new Date(`${e.date}T${e.start_time}:00`).getTime() - e.plan.leave_min * 60000, key = `leave:${e.source || ''}:${e.id}:${e.date}:${start}`;
    if (Number.isFinite(start) && !(doneKeys && doneKeys.has(key)) && now >= start - lead && now < start + 60000) out.push({ key, start, title: e.title || '', e, leave: true });
  }
  return out.sort((a, b) => a.start - b.start);
}
// Which appointments are due now: not yet alerted, with a start time, whose alert moment (start minus the lead) has come and whose start was less than a minute ago.
function apptAlertDue(events, now, leadMin, doneKeys) {
  const out = [], lead = Number(leadMin) * 60000;
  if (!Number.isFinite(lead) || lead < 0) return out;
  for (const e of events || []) {
    if (!e || !e.start_time || !e.date) continue;
    const key = `${e.source || ''}:${e.id}:${e.date}:${e.start_time}`;
    if (doneKeys && doneKeys.has(key)) continue;
    const start = new Date(`${e.date}T${e.start_time}:00`).getTime();
    if (!Number.isFinite(start)) continue;
    if (now >= start - lead && now < start + 60000) out.push({ key, start, title: e.title || '', e });
  }
  return out.sort((a, b) => a.start - b.start);
}
const phqApptSound = (function () {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  function ensure() { if (!AC) return null; try { if (!ctx) ctx = new AC(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch { return null; } return ctx; }
  function tone(c, freq, at, len, vol, type) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(c.destination); o.start(at); o.stop(at + len + 0.05);
  }
  function play(kind) {
    if (kind === 'none') return false;
    const c = ensure(); if (!c) return false;
    const t = c.currentTime;
    if (kind === 'bell') { [1, 2.76, 5.4].forEach((m, i) => tone(c, 520 * m, t, 2.2 / (1 + i), 0.3 / (1 + i))); tone(c, 520, t + 1.1, 1.8, 0.2); }
    else if (kind === 'beep') { for (let i = 0; i < 3; i++) tone(c, 880, t + i * 0.3, 0.22, 0.35); }
    else { tone(c, 660, t, 0.7, 0.3); tone(c, 880, t + 0.35, 0.9, 0.3); tone(c, 1320, t + 0.7, 1.1, 0.2); }   // chime
    return true;
  }
  return { play, unlock: ensure };
})();
let _apptTimer = null;
function apptAlertClear() {
  if (_apptTimer) { clearTimeout(_apptTimer); _apptTimer = null; }
  const el = document.getElementById('appt-alert'); if (el) el.remove();
}
function apptAlertShow(due, now) {
  apptAlertClear();
  const el = document.createElement('div');
  el.id = 'appt-alert'; el.setAttribute('role', 'alertdialog');
  const rows = due.slice(0, 3).map((d) => {
    const mins = Math.round((d.start - now) / 60000);
    const when = mins > 0 ? `in ${mins} min` : 'now';
    if (d.leave) return `<div class="aa-row"><div class="aa-when">${mins > 0 ? `Leave in ${mins} min` : 'Time to leave'}</div><div class="aa-title">${escapeHtmlD(d.title || 'Appointment')}</div>${phqPlan.line({ plan: { ...d.e.plan, leave_at: null } }, fmtTime)}</div>`;
    return `<div class="aa-row"><div class="aa-when">${escapeHtmlD(fmtTime(d.e.start_time))} · ${when}</div><div class="aa-title">${escapeHtmlD(d.title || 'Appointment')}</div></div>`;
  }).join('');
  el.innerHTML = `<div class="aa-card"><div class="aa-head">Coming up</div>${rows}<div class="aa-tap">Tap to close</div></div>`;
  el.addEventListener('click', apptAlertClear);
  (document.getElementById('rotate-wrap') || document.body).appendChild(el);
  _apptTimer = setTimeout(apptAlertClear, APPT_SHOW_MS);
}
function apptAlertTick() {
  try {
    if (typeof editModeActive !== 'undefined' && editModeActive) return;
    const s = state.settings || {}, lead = s.appt_alert_min;
    if (!(state.layout || []).some((w) => APPT_TYPES.includes(w.type))) return;
    let done;
    try { done = new Set(JSON.parse(localStorage.getItem('phq-appt-done') || '[]')); } catch { done = new Set(); }
    const now = Date.now(), off = lead === undefined || lead === null || lead === '';
    const due = [...leaveAlertDue(state.events, now, s.leave_alert_min === undefined ? 10 : s.leave_alert_min, done), ...(off ? [] : apptAlertDue(state.events, now, lead, done))];
    if (!due.length) return;
    due.forEach((d) => done.add(d.key));
    try { localStorage.setItem('phq-appt-done', JSON.stringify([...done].slice(-300))); } catch {}
    apptAlertShow(due, now);
    phqApptSound.play(['chime', 'bell', 'beep', 'none'].includes(s.appt_alert_sound) ? s.appt_alert_sound : 'chime');
  } catch (e) { /* never let an alert problem touch the screen */ }
}
window.apptAlertDue = apptAlertDue; window.leaveAlertDue = leaveAlertDue; window.apptAlertTick = apptAlertTick; window.apptAlertClear = apptAlertClear; window.phqApptSound = phqApptSound;
setInterval(apptAlertTick, 15000);
document.addEventListener('pointerdown', () => { try { phqApptSound.unlock(); } catch {} }, { once: true, capture: true });
