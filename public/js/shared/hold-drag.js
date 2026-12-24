// ── Hold, then drag ──────────────────────────────────────────────────────────
// Put a list in another order: hold a row for a moment, it lifts, drag it. A row's .hold-grip can be dragged at once, and moves it with the arrow keys. Used by every list in the
// app, on the wall and on the tablet that can be put in order. Its look is in css/shared/ui.css. A quick tap, a scroll and a press that is let go without moving do what they always did.
//   items()  the rows, in order. A row with .hold-stay cannot be moved or passed.   axis  'y' or 'x'.   drop(row)  called when the order has changed.
// While a row is in the air holdDragging is true; whoever wants to redraw the list then sets holdAfter instead.
var holdDragging = false, holdAfter = null;
function wireHoldDrag(list, { items, axis = 'y', drop }) {
  const Y = axis === 'y', HOLD_MS = 400, STILL = 8;
  const size = (el) => (Y ? el.offsetHeight : el.offsetWidth);
  // A wall that hangs on its side turns its page with CSS (#rotate-wrap), so "down the list" can be any direction on the glass. Everything below is measured along the list.
  const along = (x, y) => { const w = list.closest('#rotate-wrap'), t = w ? ((/rotate\((\d+)deg\)/.exec(w.style.transform) || [])[1] | 0) : 0; return (Y ? { 90: -x, 180: -y, 270: x }[t] : { 90: y, 180: -x, 270: -y }[t]) ?? (Y ? y : x); };
  const ends = (r) => [along(r.left, r.top), along(r.right, r.bottom)].sort((a, b) => a - b);
  const start = (el) => {                                                   // where a row belongs on the screen, wherever it is being drawn at the moment
    const p = el.offsetParent, top = ends(p.getBoundingClientRect())[0];
    return Y ? top + p.clientTop - p.scrollTop + el.offsetTop : top + p.clientLeft - p.scrollLeft + el.offsetLeft;
  };
  const shift = (px) => (px ? `translate${Y ? 'Y' : 'X'}(${px}px)` : '');
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const glide = (el, px) => {                                               // from px away to its place
    if (calm()) { el.style.transform = ''; return; }
    el.style.transition = 'none'; el.style.transform = shift(px); void el.offsetWidth;
    el.style.transition = 'transform .18s ease-out'; el.style.transform = '';
    setTimeout(() => { if (!el.classList.contains('hold-lift')) el.style.transition = ''; }, 220);
  };
  // The row itself never leaves the page: a phone loses track of a finger whose element is taken out. Its neighbor steps over it.
  const step = (el, dir) => {
    const all = items(), other = all[all.indexOf(el) + dir];
    if (!other || other.classList.contains('hold-stay')) return null;
    const was = start(other);
    list.insertBefore(other, dir > 0 ? el : el.nextSibling);
    glide(other, was - start(other));
    return other;
  };
  if (getComputedStyle(list).position === 'static') list.style.position = 'relative';     // so a row's offset is counted from the list, and scrolling the page in mid-drag is seen
  let press = null;

  const place = () => {
    const { el, grab } = press, at = press.at - grab, end = at + size(el);
    for (let n = items().length; n > 0; n--) {
      const all = items(), i = all.indexOf(el), next = all[i + 1], prev = all[i - 1];
      if (next && end > start(next) + size(next) / 2 && step(el, 1)) continue;
      if (prev && at < start(prev) + size(prev) / 2 && step(el, -1)) continue;
      break;
    }
    el.style.transform = shift(at - start(el));
  };
  const lift = () => {
    if (!press || !press.el.isConnected) { stop(); return; }
    const { el } = press;
    holdDragging = press.up = true;
    press.order = items(); press.after = press.order[press.order.length - 1].nextSibling;
    press.grab = press.at - start(el);
    el.style.transition = 'none';
    el.classList.add('hold-lift'); document.body.classList.add('hold-dragging');
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* not allowed */ } }
    if (Y) requestAnimationFrame(scroll);
  };
  // Near the top or the bottom of what scrolls, the page comes along.
  const scroll = () => {
    if (!press || !press.up) return;
    requestAnimationFrame(scroll);
    let box = list;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (!box || !press.moved) return;
    const [top, end] = ends(box.getBoundingClientRect()), tabs = document.getElementById('main-tabs'), EDGE = 70;
    const bar = tabs && !tabs.contains(list) && box.id === 'content' ? tabs.getBoundingClientRect().top : 0;
    const foot = bar > window.innerHeight / 2 ? Math.min(end, bar) : end;
    const by = press.at < top + EDGE ? press.at - top - EDGE : press.at > foot - EDGE ? press.at - foot + EDGE : 0;
    if (!by) return;
    const was = box.scrollTop;
    box.scrollTop += Math.max(-12, Math.min(12, by / 5));
    if (box.scrollTop !== was) place();
  };
  const move = (e) => {
    if (!press || e.pointerId !== press.id) return;
    const far = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (!press.up) {
      if (press.grip ? far > 3 : false) lift();
      else { if (far > STILL) stop(); return; }                             // a scroll or a swipe
    }
    if (!press) return;
    press.at = along(e.clientX, e.clientY);
    if (!press.moved) {
      if (far <= 4) return;
      press.moved = true;
      try { press.el.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    }
    place();
  };
  const stop = (keep) => {
    const p = press;
    press = null;
    if (!p) return;
    clearTimeout(p.timer);
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true); window.removeEventListener('blur', cancel);
    if (!p.up) return;
    const { el } = p, seen = start(el) + (p.moved ? p.at - p.grab - start(el) : 0);
    if (!keep) p.order.forEach((x) => list.insertBefore(x, p.after));
    if (p.moved) {                                                          // letting go is not a tap
      const eat = (e) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', eat, true), 350);
    }
    const changed = keep && items().some((x, i) => x !== p.order[i]), after = holdAfter;
    holdDragging = false; holdAfter = null;
    if (changed) drop(el);
    el.classList.remove('hold-lift'); document.body.classList.remove('hold-dragging');
    if (el.isConnected) glide(el, seen - start(el));
    if (after && !changed) after();
  };
  const up = (e) => { if (press && e.pointerId === press.id) stop(true); };
  const cancel = (e) => { if (press && (e.pointerId === undefined || e.pointerId === press.id)) stop(false); };
  const key = (e) => { if (e.key === 'Escape' && press && press.up) { e.preventDefault(); e.stopPropagation(); stop(false); } };

  list.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button || press || holdDragging || e.holdTaken) return;
    const el = items().find((x) => x.contains(e.target));
    if (!el || el.classList.contains('hold-stay')) return;
    const grip = !!e.target.closest('.hold-grip');
    if (!grip && e.target.closest('input, select, textarea, canvas, video, audio, [contenteditable="true"]')) return;
    press = { el, grip, id: e.pointerId, x: e.clientX, y: e.clientY, at: along(e.clientX, e.clientY) };
    e.holdTaken = true;                                                      // a list inside a card that can be moved itself: only the inner one is held
    if (!grip) press.timer = setTimeout(lift, HOLD_MS);
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true); window.addEventListener('blur', cancel);
  });
  // With a row in the air the finger must not scroll the page or pull to refresh, nor open the browser's own long-press menu.
  list.addEventListener('touchmove', (e) => { if (press && (press.up || press.grip)) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); } }, { passive: false });
  list.addEventListener('contextmenu', (e) => { if (press) e.preventDefault(); });
  list.addEventListener('dragstart', (e) => { if (press) e.preventDefault(); });
  list.addEventListener('keydown', (e) => {
    const dir = { [Y ? 'ArrowUp' : 'ArrowLeft']: -1, [Y ? 'ArrowDown' : 'ArrowRight']: 1 }[e.key];
    if (!dir || press || !e.target.closest('.hold-grip')) return;
    const el = items().find((x) => x.contains(e.target));
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    if (!step(el, dir)) return;
    const i = items().indexOf(el), name = list.dataset.hold;
    drop(el);
    if (name) refocus(name, i, 0);
  });
  // A list with data-hold="name" that is drawn again after a move: the grip that was in use gets the focus back.
  const refocus = (name, i, n) => {
    const l = document.querySelector(`[data-hold="${name}"]`), g = l && l.querySelectorAll('.hold-grip')[i];
    if (g && !document.activeElement.classList.contains('hold-grip')) g.focus({ preventScroll: true });
    if (n < 12) setTimeout(() => refocus(name, i, n + 1), 60);
  };
}
// Puts arr in the order its rows are in now. Each row says where it was in the array (data-i).
function holdOrder(rows, arr) { arr.splice(0, arr.length, ...[...rows].map((r) => arr[Number(r.dataset.i)])); return arr; }
const holdGripHtml = (attrs = '') => `<button type="button" class="hold-grip" title="Move" aria-label="Move" ${attrs}><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5" cy="3" r="1.4"/><circle cx="11" cy="3" r="1.4"/><circle cx="5" cy="8" r="1.4"/><circle cx="11" cy="8" r="1.4"/><circle cx="5" cy="13" r="1.4"/><circle cx="11" cy="13" r="1.4"/></svg></button>`;
