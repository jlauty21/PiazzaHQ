// Hours on certain days ({ start: '22:00', end: '06:00', days: [0-6] or [] for every day }): is this moment inside any of them? Used by the wall (screensaver, screen off hours)
// and by the server (switching the TV off and on). Hours that run past midnight belong to the day they start on.
(function (root) {
  'use strict';
  const mins = (t) => { const m = /^(\d\d):(\d\d)$/.exec(String(t)); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  function inHours(rules, day, now) {
    for (const r of Array.isArray(rules) ? rules : []) {
      const a = mins(r && r.start), b = mins(r && r.end);
      if (a === null || b === null || a === b) continue;
      const days = Array.isArray(r.days) && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6];
      if (a < b ? days.includes(day) && now >= a && now < b : (days.includes(day) && now >= a) || (days.includes((day + 6) % 7) && now < b)) return true;
    }
    return false;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { inHours };
  else root.inHours = inHours;
})(typeof window !== 'undefined' ? window : globalThis);
