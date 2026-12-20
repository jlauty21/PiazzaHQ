// The /tablet web app: the Apple TV remote. A remote tile set to "Apple TV" (and not rearranged into a plain grid) opens this pad instead of the usual one. It is laid out like
// the remote built into an iPhone: the device name between a close button and a power button, a big touch area (swipe to move, tap to select, a quick flick also moves),
// volume on the edge of the touch area, skip back and forward 10 seconds at its foot, then play/pause, a big Back and the TV (home) button.
// Every press goes through tbRemotePress (02-tiles.js), so the server still finds the command in the saved layout. A tile that needs a PIN asks once per opening.

// Whether a remote tile gets this pad: an Apple TV remote whose buttons were not rearranged (an arranged one keeps its plain grid).
function tbAtvLook(tile) {
  const cfg = tile.remote || {};
  return cfg.preset === 'appletv' && !tmRemoteItems(cfg);
}

const TB_ATV_ICON = {
  close: '<path d="M6 9l6 6 6-6"/>',
  power: '<path d="M12 3v8"/><path d="M6.6 6.6a7.6 7.6 0 1 0 10.8 0"/>',
  playpause: '<path d="M3.5 6.5v11l8-5.5z"/><path d="M15.5 6.5v11M20 6.5v11"/>',
  back: '<path d="M15 4.5 7.5 12l7.5 7.5"/>',
  tv: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7"/>',
  rew: '<path d="M12 4.5a7.5 7.5 0 1 1-7.2 5.4"/><path d="M14.4 2.2 12 4.5l2.4 2.3"/><text x="12" y="15.3" text-anchor="middle" font-size="7" font-weight="600" stroke="none" fill="currentColor">10</text>',
  fwd: '<path d="M12 4.5a7.5 7.5 0 1 0 7.2 5.4"/><path d="M9.6 2.2 12 4.5 9.6 6.8"/><text x="12" y="15.3" text-anchor="middle" font-size="7" font-weight="600" stroke="none" fill="currentColor">10</text>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  minus: '<path d="M6 12h12"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/>',
  mute: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
  menu: '<path d="M5 7h14M5 12h14M5 17h14"/>',
};
const tbAtvSvg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${TB_ATV_ICON[n]}</svg>`;

function tbAppleRemote(tile, v) {
  const cfg = tile.remote || { preset: 'appletv' }, has = (k) => !!tmRemoteCommand(cfg, k);
  const key = (k, icon, cls, label) => has(k) ? `<button type="button" class="atv-k ${cls}" data-key="${k}" aria-label="${tbEsc(label)}">${tbAtvSvg(icon)}</button>` : `<span class="atv-k ${cls} atv-none"></span>`;
  const custom = cfg.custom || [];
  const box = document.createElement('div');
  box.className = 'tb-overlay tb-atv-ov';
  box.innerHTML = `<div class="tb-sheet tb-atv" role="dialog" aria-label="${tbEsc(v.label)}">
    <div class="atv-top">
      <button type="button" class="atv-k atv-c" data-close aria-label="Close">${tbAtvSvg('close')}</button>
      <div class="atv-name"><span class="atv-badge">tv</span><span class="atv-label notranslate">${tbEsc(v.label)}</span><i class="atv-dot"></i></div>
      ${has('power') || has('sleep') ? `<button type="button" class="atv-k atv-c" data-power aria-label="Power">${tbAtvSvg('power')}</button>` : '<span class="atv-k atv-c atv-none"></span>'}
    </div>
    <div class="atv-pad" data-pad>
      <div class="atv-hint">Swipe to move. Tap to select.</div>
      <i class="atv-touch"></i>
      ${has('vol_up') || has('vol_down') ? `<div class="atv-vol">${key('vol_up', 'plus', 'atv-v', 'Volume up')}${key('vol_down', 'minus', 'atv-v', 'Volume down')}</div>` : ''}
      <div class="atv-foot">${key('rewind', 'rew', 'atv-f', 'Back 10 seconds')}${has('info') ? key('info', 'info', 'atv-f', 'Info') : ''}${has('mute') ? key('mute', 'mute', 'atv-f', 'Mute') : ''}${has('menu') && !has('home') ? key('menu', 'menu', 'atv-f', 'Menu') : ''}${key('forward', 'fwd', 'atv-f', 'Forward 10 seconds')}</div>
    </div>
    <div class="atv-bottom">${key('play_pause', 'playpause', 'atv-c atv-big', 'Play or pause')}${key('back', 'back', 'atv-c atv-back', 'Back')}${key('home', 'tv', 'atv-c atv-big', 'Home')}</div>
    ${custom.length ? `<div class="atv-own">${custom.map((c, i) => `<button type="button" class="atv-pill" data-custom="${i}">${tbEsc(c.label || c.command)}</button>`).join('')}</div>` : ''}
    ${TB.preview ? '' : '<button type="button" class="atv-edit" data-edit>Rearrange tiles</button>'}
  </div>`;
  tbEl('tb-overlays').appendChild(box);
  const close = () => { box.remove(); clearTimeout(rep.t); clearInterval(rep.i); };
  box.querySelector('[data-close]').addEventListener('click', close);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  const editBtn = box.querySelector('[data-edit]'); if (editBtn) editBtn.addEventListener('click', () => { close(); tbStartEdit(); });

  // presses go out one after another, in order; a tile that needs a PIN asks once while the pad is open (again after a press is refused)
  // Each press is a round trip to the Apple TV, so a long drag could queue up dozens and keep scrolling after the finger lifted. Steps of the touch area that have not gone out yet are dropped
  // when the finger lifts (epoch), and no more than two wait at a time, so the screen follows the finger and stops when it stops.
  let pin, queue = Promise.resolve(), epoch = 0, waiting = 0;
  const DIRS = { up: 1, down: 1, left: 1, right: 1 };
  const send = (k, index) => {
    if (k && !has(k)) return;
    const dir = !!DIRS[k], mine = epoch;
    if (dir) { if (waiting >= 2) return; waiting++; }
    queue = queue.then(async () => {
      if (dir) { waiting--; if (mine !== epoch) return; }
      if (!box.isConnected) return;
      if (tile.needs_pin && pin === undefined) { const p = await tbTilePin(tile.label || v.label); if (p === null) return; pin = p; }
      const ok = await tbRemotePress(tile, k, index, tile.needs_pin ? pin : undefined);
      if (!ok && tile.needs_pin) pin = undefined;
    }).catch(() => {});
  };

  // the power button: wakes the Apple TV when it is off, puts it to sleep when it is on
  const dot = box.querySelector('.atv-dot');
  const isOn = () => ((TB.ents[tile.ref] || {}).state || '') !== 'off';
  const showState = () => { dot.classList.toggle('on', isOn()); };
  showState();
  const pw = box.querySelector('[data-power]');
  if (pw) pw.addEventListener('click', () => {
    send(isOn() && has('sleep') ? 'sleep' : has('power') ? 'power' : 'sleep');
    setTimeout(async () => { await tbRefreshHa(); if (box.isConnected) showState(); }, 1500);
  });

  // the buttons; volume repeats while held, like the side buttons of a phone
  const rep = { t: 0, i: 0, fired: false };
  box.querySelectorAll('button.atv-k[data-key]').forEach((b) => {
    const k = b.dataset.key;
    b.addEventListener('click', () => { if (rep.fired) { rep.fired = false; return; } send(k); });
    if (k === 'vol_up' || k === 'vol_down') {
      const stop = () => { clearTimeout(rep.t); clearInterval(rep.i); };
      b.addEventListener('pointerdown', () => { stop(); rep.fired = false; rep.t = setTimeout(() => { rep.fired = true; send(k); rep.i = setInterval(() => send(k), 250); }, 450); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
    }
  });
  box.querySelectorAll('[data-custom]').forEach((b) => b.addEventListener('click', () => send(null, Number(b.dataset.custom))));

  // the touch area: each 48 px of a drag is one step in that direction, a quick flick is one step, a tap is select
  const pad = box.querySelector('[data-pad]'), touch = pad.querySelector('.atv-touch'), STEP = 48;
  let st = null;
  const at = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const nudge = (dir) => { pad.classList.remove('n-up', 'n-down', 'n-left', 'n-right'); void pad.offsetWidth; pad.classList.add('n-' + dir); };
  const move = (dir) => { nudge(dir); send(dir); };
  pad.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    try { pad.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
    const [x, y] = at(e);
    st = { x0: x, y0: y, ax: x, ay: y, t: Date.now(), moved: false, id: e.pointerId };
    pad.classList.add('used');
    touch.style.transform = `translate(${x}px, ${y}px)`; touch.classList.add('on');
  });
  pad.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const [x, y] = at(e);
    touch.style.transform = `translate(${x}px, ${y}px)`;
    const dx = x - st.ax, dy = y - st.ay;
    if (Math.abs(dx) >= STEP && Math.abs(dx) >= Math.abs(dy)) { move(dx > 0 ? 'right' : 'left'); st.ax = x; st.ay = y; st.moved = true; }
    else if (Math.abs(dy) >= STEP) { move(dy > 0 ? 'down' : 'up'); st.ax = x; st.ay = y; st.moved = true; }
  });
  const end = (e, cancelled) => {
    if (!st || e.pointerId !== st.id) return;
    const [x, y] = at(e), dx = x - st.x0, dy = y - st.y0, dist = Math.hypot(dx, dy), quick = Date.now() - st.t < 350;
    touch.classList.remove('on');
    epoch++;                                                   // steps still waiting from this drag are not sent after the finger lifts
    if (!cancelled && !st.moved) {
      if (dist < 14 && Date.now() - st.t < 700) { pad.classList.remove('tap'); void pad.offsetWidth; pad.classList.add('tap'); send('ok'); }
      else if (dist >= 20 && quick) move(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    }
    st = null;
  };
  pad.addEventListener('pointerup', (e) => end(e, false));
  pad.addEventListener('pointercancel', (e) => end(e, true));
  // arrow keys and Enter work too, for a tablet with a keyboard
  box.tabIndex = -1; box.focus({ preventScroll: true });
  box.addEventListener('keydown', (e) => {
    const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'esc', Backspace: 'back' }[e.key];
    if (!k || e.target.closest('input, textarea') || ((k === 'ok' || k === 'esc') && e.target.closest('button'))) return;
    e.preventDefault();
    if (k === 'esc') close(); else if (k === 'ok' || k === 'back') send(k); else move(k);
  });
}
