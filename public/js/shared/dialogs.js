// ── In-app dialogs ──
// appConfirm / appPrompt / appAlert replace the browser's own pop-ups, which look foreign, cannot name their button and freeze the page.
//   if (!await appConfirm('Delete this event?')) return;          the button says Delete
//   const which = await appChoose('Which ones?', [['one', 'Only this one'], ['all', 'All of them']]);   the value of the button, or null when cancelled
//   const name = await appPrompt('Name this display:', 'Kitchen'); a string, or null when cancelled - the same answers as the browser's prompt()
// One shows at a time; a second one waits for the first. Assigned to window so a test can put its own in their place (see test/ui/lib.js).
(function () {
  let last = Promise.resolve();
  const inLine = (fn) => { const p = last.then(fn, fn); last = p.catch(() => {}); return p; };
  const say = (s) => (window.i18n && window.i18n.t ? window.i18n.t(String(s)) : String(s));
  // Where the question goes: into the full-screen element (only what is in it can be seen); on the wall into its turned page (#rotate-wrap), unless the tap came from a popup on top of that; else the page.
  let tapped = null;
  document.addEventListener('pointerdown', (e) => { tapped = e.target; }, { capture: true, passive: true });
  const host = () => {
    const wrap = document.getElementById('rotate-wrap'), above = tapped && tapped.isConnected && tapped !== document.body && tapped !== document.documentElement && wrap && !wrap.contains(tapped);
    return document.fullscreenElement || (wrap && !above ? wrap : document.body);
  };
  const VERBS = { Delete: 1, Remove: 1, Clear: 1, Disconnect: 1, Reset: 1, Forget: 1, Hide: 0, Redeem: 0, Restore: 0 };      // 1 = takes something away, so the button is red

  function open(kind, message, value, opts) {
    return new Promise((resolve) => {
      const verb = (/^[A-Z][a-z]+/.exec(String(message)) || [''])[0];
      const known = kind === 'confirm' && verb in VERBS;
      const okText = opts.ok || (known ? verb : kind === 'confirm' ? 'Continue' : 'OK');
      const back = document.activeElement;
      const el = document.createElement('div');
      el.className = 'app-dialog';
      el.innerHTML = `<form class="app-dialog-box" role="${kind === 'prompt' ? 'dialog' : 'alertdialog'}" aria-modal="true" aria-labelledby="app-dialog-msg" autocomplete="off">
        <div class="app-dialog-msg" id="app-dialog-msg"></div>
        ${kind === 'prompt' ? `<input class="form-input app-dialog-input" type="${opts.secret ? 'password' : 'text'}" aria-labelledby="app-dialog-msg" autocomplete="off">` : ''}
        <div class="app-dialog-btns">
          ${kind === 'alert' ? '' : '<button type="button" class="btn app-dialog-cancel">Cancel</button>'}
          ${kind === 'choose' ? value.map((_, i) => `<button type="button" class="btn app-dialog-pick${opts.danger ? ' btn-danger' : ''}" data-i="${i}"></button>`).join('') : `<button type="submit" class="btn app-dialog-ok ${known && VERBS[verb] ? 'btn-danger' : 'btn-primary'}"></button>`}
        </div></form>`;
      const picks = [...el.querySelectorAll('.app-dialog-pick')], input = el.querySelector('input'), ok = picks[0] || el.querySelector('.app-dialog-ok'), cancel = el.querySelector('.app-dialog-cancel');
      el.querySelector('.app-dialog-msg').textContent = say(message);
      if (kind === 'choose') { el.querySelector('.app-dialog-btns').classList.add('stack'); picks.forEach((b, i) => { b.textContent = say(value[i][1]); b.addEventListener('click', () => done(value[i][0])); }); }
      else ok.textContent = say(okText);
      if (input) input.value = value == null ? '' : String(value);
      const no = kind === 'prompt' || kind === 'choose' ? null : kind === 'alert' ? undefined : false;
      const done = (answer) => {
        document.removeEventListener('keydown', keys, true);
        el.remove();
        if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
        resolve(answer);
      };
      // Escape answers no; Tab stays inside. Caught before the page's own shortcuts, so Escape does not also close the sheet underneath.
      const keys = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(no); }
        else if (e.key === 'Tab') {
          const stops = (picks.length ? [...picks, cancel] : [input, cancel, ok]).filter(Boolean), i = stops.indexOf(document.activeElement);
          e.preventDefault(); stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
        }
      };
      document.addEventListener('keydown', keys, true);
      el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); if (kind === 'choose') return; done(kind === 'prompt' ? input.value : kind === 'alert' ? undefined : true); });
      if (cancel) cancel.addEventListener('click', () => done(no));
      el.addEventListener('pointerdown', (e) => { if (e.target === el) e.preventDefault(); });
      el.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === el) done(no); });      // a tap beside it is Cancel, and never a tap on the page behind
      host().appendChild(el);
      if (input) { input.focus(); input.select(); } else ok.focus();
    });
  }
  window.appConfirm = (message, opts) => inLine(() => open('confirm', message, null, opts || {}));
  window.appChoose = (message, choices, opts) => inLine(() => open('choose', message, choices, opts || {}));
  window.appPrompt = (message, value, opts) => inLine(() => open('prompt', message, value, opts || {}));
  window.appAlert = (message, opts) => inLine(() => open('alert', message, null, opts || {}));
})();
