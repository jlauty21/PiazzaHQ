// ── Screen off hours (Devices > the screen > Screen Off Hours) ──
// During the hours the wall is a plain black page, over everything except what must be seen or heard anyway (camera and doorbell popups, alarms, alerts: they stand above it).
// The TV itself is switched off and on by the server when TV Control is set up (checkSleepHours in server.js); the black page is there either way, so a TV that wakes by itself stays dark.
// A tap or a key lights the screen until it has been left alone for five minutes, and is not passed on to what is underneath. "Power on" from the app lights it for the rest of these hours.
(function initScreenOffHours() {
  if (IS_PREVIEW) return;
  const GRACE_MS = 60000, AWAKE_MS = 5 * 60000;      // someone who is using the screen when the hours begin is not cut off
  let lastInput = -GRACE_MS, idleNeeded = GRACE_MS, swallowUntil = 0, lifted = false;
  const el = document.createElement('div');
  el.id = 'screen-off'; el.hidden = true;
  document.getElementById('rotate-wrap').appendChild(el);
  function tick() {
    const d = new Date(), inside = inHours(displayConfig.sleepHours, d.getDay(), d.getHours() * 60 + d.getMinutes());
    if (!inside) { lifted = false; idleNeeded = GRACE_MS; }
    const busy = (typeof editModeActive !== 'undefined' && editModeActive) || (window.presentationActive && window.presentationActive());
    el.hidden = !(inside && !lifted && !busy && performance.now() - lastInput >= idleNeeded);
  }
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown'].forEach((type) => window.addEventListener(type, (e) => {
    const now = performance.now(), black = !el.hidden;
    if (black && type !== 'keydown' && e.target !== el) return;      // a tap on a popup above the black: it gets the tap, and the screen stays dark
    if (!black && now >= swallowUntil) { lastInput = now; return; }
    e.stopPropagation(); if (e.cancelable) e.preventDefault();
    if (black) { lastInput = now; idleNeeded = AWAKE_MS; el.hidden = true; swallowUntil = now + 700; }
  }, { capture: true, passive: false }));
  window.screenOffTick = tick;
  window.screenOffLift = () => { lifted = true; tick(); };
  setInterval(tick, 5000);
})();
