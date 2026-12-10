'use strict';
// Why did the screen come back on? (Markus, Dec 2026: "the screen does not stay off after the scheduled switch-off, something wakes it".) Nothing on this server turns a screen on
// except an On time and the Power On button, so when a cut screen lights up again on its own, the cause is somewhere else and the only way to find it is a record of what was going on.
// This keeps a short in-memory trail of screen-related events (a switch-off or switch-on request, a schedule firing, the pointer nudge after a page load, whether it was skipped) and,
// after a screen has been switched off, checks every 20 seconds whether it is still off. The moment it is on again with no switch-on request in between, ONE line goes to the log
// (journalctl -u piazzahq) saying how long it had been off and what happened since. It only reads the screen's state, never changes it, and logs nothing while the screen stays off.
// Covered by test/unit/screen-watch.test.js.
module.exports = function createScreenWatch({ isScreenOff, log, now, setIntervalFn, clearIntervalFn, pollMs, maxWatchMs, trailSize }) {
  const say = log || (() => {});
  const clock = now || Date.now;
  const every = setIntervalFn || setInterval;
  const stop = clearIntervalFn || clearInterval;
  const POLL = pollMs || 20 * 1000;
  const MAX_WATCH = maxWatchMs || 24 * 60 * 60 * 1000;     // a screen cut for a day or more is not a wake-up worth hunting
  const SIZE = trailSize || 30;

  const trail = [];                                         // { t, what }
  let cutAt = 0, cutWhy = '', timer = null, checking = false;

  const hhmmss = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
  const minutes = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? 'under a minute' : m === 1 ? '1 minute' : `${m} minutes`; };

  // remember something that happened (kept in memory only; the newest SIZE)
  function note(what) {
    trail.push({ t: clock(), what: String(what) });
    while (trail.length > SIZE) trail.shift();
  }
  function stopWatching() { if (timer) { stop(timer); timer = null; } cutAt = 0; cutWhy = ''; }

  // the screen has just been switched off (by a schedule or by hand): start watching it
  function cut(why) {
    note('screen switched off' + (why ? ' (' + why + ')' : ''));
    cutAt = clock(); cutWhy = why || '';
    if (!timer) { timer = every(() => { tick().catch(() => {}); }, POLL); if (timer && timer.unref) timer.unref(); }
  }
  // a switch-on was asked for: that is the expected way back, nothing to report
  function restored(why) {
    note('screen switched on' + (why ? ' (' + why + ')' : ''));
    stopWatching();
  }

  async function tick() {
    if (!cutAt || checking) return false;
    if (clock() - cutAt > MAX_WATCH) { stopWatching(); return false; }
    checking = true;
    try {
      let off = true;
      try { off = !!(await isScreenOff()); } catch (e) { off = true; }       // cannot tell: say nothing
      if (off) return false;
      const since = trail.filter((e) => e.t >= cutAt && !/^screen switched off/.test(e.what));
      const shown = since.slice(-12).map((e) => `${hhmmss(e.t)} ${e.what}`).join('; ');
      say(`[screen-watch] the screen came back on by itself, ${minutes(clock() - cutAt)} after it was switched off at ${hhmmss(cutAt)}${cutWhy ? ' (' + cutWhy + ')' : ''}, and nothing asked for it. ` +
        (shown ? `What happened in between: ${shown}.` : 'Nothing else was recorded in between, so it was not the pointer nudge, a schedule or a request from the app.'));
      stopWatching();
      return true;
    } finally { checking = false; }
  }

  return { note, cut, restored, tick, trail: () => trail.slice(), watching: () => !!cutAt };
};
