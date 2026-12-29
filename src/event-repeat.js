'use strict';
// Repeating events made in the app. A series is ONE row in `events`: its first day, a rule in the calendar standard's own words
// (repeat_rule, e.g. "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270601") and the days left out (repeat_except, a JSON list of dates).
// The single days are worked out when somebody asks for a date range, so a series never fills the table. Pure date logic, no database.
// Dates are counted in UTC on purpose: a day is then always 24 hours, whatever the clocks do.
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DAY = 86400000;
const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => iso(ms(d) + n * DAY);
const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(ms(d)) && iso(ms(d)) === d;
// "Every 2 weeks" is counted in whole weeks. They begin on Monday unless the rule says otherwise (WKST=SU, which Google adds for a calendar that begins on Sunday).
const weekOf = (t, first) => t - ((new Date(t).getUTCDay() - CODES.indexOf(first || 'MO') + 7) % 7) * DAY;

// text -> { freq, interval, days: ['TU'] (weekly), nth: { n, day } (monthly on "the 2nd Tuesday"), until, count } or null when it is a rule this app cannot show.
// start: the first day; a part that only repeats what the first day already says (BYMONTHDAY=5 on a 5th) is dropped, as Google and Apple add those.
function parseRule(text, start, untilDate) {
  const p = {};
  for (const part of String(text || '').replace(/^RRULE:/i, '').split(';')) { const [k, v] = part.split('='); if (k && v) p[k.trim().toUpperCase()] = v.trim().toUpperCase(); }
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(p.FREQ || '')) return null;
  const r = { freq: p.FREQ, interval: Math.min(99, Math.max(1, parseInt(p.INTERVAL, 10) || 1)), days: null, nth: null, until: null, count: null, wkst: null };
  if (p.WKST && !CODES.includes(p.WKST)) return null;
  for (const k of Object.keys(p)) if (!['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'COUNT', 'WKST', 'BYMONTHDAY', 'BYMONTH'].includes(k)) return null;
  if (p.BYMONTHDAY && !(r.freq !== 'WEEKLY' && start && Number(p.BYMONTHDAY) === +start.slice(8, 10))) return null;
  if (p.BYMONTH && !(r.freq === 'YEARLY' && start && Number(p.BYMONTH) === +start.slice(5, 7))) return null;
  if (p.BYDAY) {
    const list = p.BYDAY.split(',');
    if (list.every((c) => CODES.includes(c)) && (r.freq === 'WEEKLY' || r.freq === 'DAILY')) {
      if (r.freq === 'DAILY') { if (r.interval > 1) return null; r.freq = 'WEEKLY'; }
      r.days = CODES.filter((c) => list.includes(c));
    } else {
      const m = list.length === 1 && r.freq === 'MONTHLY' && /^([1-4]|-1)(SU|MO|TU|WE|TH|FR|SA)$/.exec(list[0]);
      if (!m) return null;
      r.nth = { n: Number(m[1]), day: m[2] };
    }
  }
  if (p.WKST && p.WKST !== 'MO' && r.freq === 'WEEKLY' && r.interval > 1 && r.days) r.wkst = p.WKST;      // otherwise it changes nothing
  if (p.UNTIL) {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(p.UNTIL);
    r.until = (untilDate && untilDate(p.UNTIL)) || (m ? `${m[1]}-${m[2]}-${m[3]}` : null);
    if (!isDate(r.until)) return null;
  } else if (p.COUNT) { r.count = Math.min(1000, parseInt(p.COUNT, 10) || 0); if (r.count < 1) return null; }
  return r;
}
function ruleText(r, untilText) {
  const out = ['FREQ=' + r.freq];
  if (r.interval > 1) out.push('INTERVAL=' + r.interval);
  if (r.days) out.push('BYDAY=' + r.days.join(','));
  if (r.nth) out.push('BYDAY=' + r.nth.n + r.nth.day);
  if (r.wkst) out.push('WKST=' + r.wkst);
  if (r.until) out.push('UNTIL=' + (untilText || r.until.replace(/-/g, '')));
  return out.join(';');
}
// Does the rule fall on this day? (Without the end and the days left out.) A month that has no 31st is skipped, as Google and Apple do.
function fallsOn(r, start, day) {
  if (day < start) return false;
  const a = ms(start), b = ms(day), da = new Date(a), db = new Date(b);
  const months = (db.getUTCFullYear() - da.getUTCFullYear()) * 12 + db.getUTCMonth() - da.getUTCMonth();
  if (r.freq === 'DAILY') return ((b - a) / DAY) % r.interval === 0;
  if (r.freq === 'WEEKLY') return (r.days || [CODES[da.getUTCDay()]]).includes(CODES[db.getUTCDay()]) && ((weekOf(b, r.wkst) - weekOf(a, r.wkst)) / DAY / 7) % r.interval === 0;
  if (r.freq === 'MONTHLY') {
    if (months % r.interval) return false;
    if (!r.nth) return db.getUTCDate() === da.getUTCDate();
    if (CODES[db.getUTCDay()] !== r.nth.day) return false;
    return r.nth.n > 0 ? Math.ceil(db.getUTCDate() / 7) === r.nth.n : new Date(b + 7 * DAY).getUTCMonth() !== db.getUTCMonth();
  }
  return db.getUTCMonth() === da.getUTCMonth() && db.getUTCDate() === da.getUTCDate() && (months / 12) % r.interval === 0;
}
const LONGEST = 366 * 300;                                                // how far ahead the last of "50 times" is looked for, in days
// A rule as it is kept: checked, tidy, and with "10 times" turned into the day of the 10th one. Also moves the first day to one the rule falls on.
// Returns { rule, date } or null.
function cleanRule(text, start, untilDate) {
  if (!isDate(start)) return null;
  const r = parseRule(text, start, untilDate);
  if (!r) return null;
  let date = start;
  // With a rule by weekday the first day may be another one ("Tuesdays and Thursdays", made on a Monday): begin at the first that fits.
  if (r.days || r.nth) { const from = r.freq === 'WEEKLY' ? { ...r, interval: 1 } : { ...r, interval: 1 }; for (let i = 0; i < 62 && !fallsOn(from, start, date); i++) date = addDays(date, 1); }
  if (r.freq === 'WEEKLY' && r.days && r.days.length === 1 && r.days[0] === CODES[new Date(ms(date)).getUTCDay()]) { r.days = null; r.wkst = null; }      // "weekly on its own weekday" is just weekly
  if (r.count) {
    let n = 0, d = date, last = date;
    for (let i = 0; i < LONGEST && n < r.count; i++, d = addDays(d, 1)) if (fallsOn(r, date, d)) { n++; last = d; }
    if (n < r.count) return null;                                       // its end is too far away to work out: better not to show it than to end it early
    r.until = last; r.count = null;
  }
  if (r.until && r.until < date) r.until = date;
  return { rule: ruleText(r), date };
}
const exceptDays = (ev) => { try { const l = JSON.parse(ev.repeat_except || '[]'); return Array.isArray(l) ? l.filter(isDate) : []; } catch { return []; } };
// The days (first days, for an event of several days) of this event that touch from..to.
function occurrences(ev, from, to) {
  const span = ev.end_date && ev.end_date > ev.date ? daysBetween(ev.date, ev.end_date) : 0;
  const r = ev.repeat_rule ? parseRule(ev.repeat_rule, ev.date) : null;
  if (!r) return ev.date <= to && addDays(ev.date, span) >= from ? [ev.date] : [];
  const out = [], skip = new Set(exceptDays(ev)), end = r.until && r.until < to ? r.until : to;
  const begin = addDays(from, -span);
  for (let d = begin > ev.date ? begin : ev.date; d <= end; d = addDays(d, 1)) if (!skip.has(d) && fallsOn(r, ev.date, d)) out.push(d);
  return out;
}
// One row -> the rows to show in from..to. Every one keeps the id of the series; `date` is its own day and `series_date` the first day of the series.
function expandEvent(ev, from, to) {
  if (!ev.repeat_rule) return occurrences(ev, from, to).length ? [ev] : [];
  const span = ev.end_date && ev.end_date > ev.date ? daysBetween(ev.date, ev.end_date) : 0;
  return occurrences(ev, from, to).map((d) => ({ ...ev, date: d, end_date: span ? addDays(d, span) : null, series_date: ev.date }));
}
const isOccurrence = (ev, day) => isDate(day) && occurrences({ ...ev, end_date: null }, day, day).length === 1;

module.exports = { CODES, isDate, addDays, daysBetween, parseRule, ruleText, cleanRule, fallsOn, occurrences, expandEvent, exceptDays, isOccurrence };
