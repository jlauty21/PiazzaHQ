// Getting there: the plan of a calendar event (who drives, when to leave, what to bring). One line under an event, the list to tick off, and the form; used by the
// wall display, the app and the tablet page. The plan arrives with the event as e.plan (src/event-plans.js). Names and items are what the family typed: never translated.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (text, vars) => { const s = window.i18n && window.i18n.t ? window.i18n.t(text) : text; return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m)); };
  const keyOf = (e) => `${e.source === 'ical' ? 'ical' : 'local'}:${e.id}`;
  const clock = (fmt, t) => (fmt ? fmt(t) : t);
  const part = (icon, text) => `<span class="evp-p notranslate" translate="no">${phqIco(icon)}<span>${esc(text)}</span></span>`;
  function who(p) {
    if (p.to && p.to === p.back) return [T('{name} drives', { name: p.to })];
    return [p.to && T('{name} drives there', { name: p.to }), p.back && T('{name} drives back', { name: p.back })].filter(Boolean);
  }
  // The line under an event: when to leave, who drives and what is not packed yet. '' without a plan.
  function line(e, fmt, short) {
    const p = e && e.plan; if (!p) return '';
    const out = [], left = p.bring.filter((b) => !b.done);
    if (p.leave_at) out.push(part('clock', T('Leave at {time}', { time: clock(fmt, p.leave_at) })));
    if (!short || !out.length) {
      if (p.to || p.back) out.push(part('car', who(p).join(', ')));
      if (p.bring.length) out.push(part(left.length ? 'bag' : 'check', left.length ? left.map((b) => b.t).join(', ') : T('All packed')));
    }
    return `<div class="evp-line">${out.join('')}</div>`;
  }
  // The plan in full, for the popup of one event; what to bring can be ticked off.
  function full(e, fmt) {
    const p = e && e.plan; if (!p) return '';
    const row = (icon, text) => `<div class="evp-row notranslate" translate="no">${phqIco(icon)}<span>${esc(text)}</span></div>`;
    return `<div class="evp-full">${p.leave_at ? row('clock', T('Leave at {time}', { time: clock(fmt, p.leave_at) })) : ''}${who(p).map((w) => row('car', w)).join('')}
      ${p.bring.length ? `<div class="evp-h">What to bring</div><div class="evp-list">${p.bring.map((b, i) => `<button type="button" class="evp-item${b.done ? ' done' : ''}" data-evp-tick="${i}" role="checkbox" aria-checked="${b.done}">${phqIco(b.done ? 'boxon' : 'boxoff')}<span class="notranslate" translate="no">${esc(b.t)}</span></button>`).join('')}</div>` : ''}</div>`;
  }
  // box holds full(e). send(path, method, body) resolves to the answer, or to null when it failed. It ticks at once and goes back when the save fails.
  function wireTicks(box, e, send, after) {
    box.querySelectorAll('[data-evp-tick]').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const it = e.plan.bring[Number(b.dataset.evpTick)], show = () => { b.classList.toggle('done', it.done); b.setAttribute('aria-checked', String(it.done)); b.querySelector('svg').outerHTML = phqIco(it.done ? 'boxon' : 'boxoff'); };
      it.done = !it.done; show();
      if (await send('/api/event-plans/tick', 'POST', { event_key: keyOf(e), date: e.date, item: it.t, on: it.done })) { if (after) after(); } else { it.done = !it.done; show(); }
    }));
  }

  const LEAVE = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 120, 150, 180];
  const lengthText = (m) => (m < 60 ? T('{n} min before', { n: m }) : m === 60 ? T('1 hour before') : m % 60 ? T('{h} h {m} min before', { h: Math.floor(m / 60), m: m % 60 }) : T('{h} hours before', { h: m / 60 }));
  const before = (hhmm, min) => { const [h, m] = hhmm.split(':').map(Number), x = (h * 60 + m - min + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  // The form as a dialog. o: { event, fmt, send, get, toast, saved }. get / send resolve to null when they failed; an answer with `error` says why.
  async function edit(o) {
    const e = o.event, key = keyOf(e), info = await o.get(`/api/event-plans/form?key=${encodeURIComponent(key)}&date=${e.date}`);
    if (!info || info.error) { o.toast((info && info.error) || 'Could not open it. Check your connection.'); return; }
    let only = !!info.day;                                                // this day already has a plan of its own
    const start = info.day || info.every || { to: '', back: '', leave_min: null, bring: [] };
    const v = { to: start.to, back: start.back, leave: start.leave_min, bring: [...start.bring] }, names = [...info.names];
    for (const w of [v.to, v.back]) if (w.startsWith('n:') && !names.includes(w.slice(2))) names.push(w.slice(2));
    const el = document.createElement('div');
    el.className = 'app-dialog evp-dialog';
    el.innerHTML = `<form class="app-dialog-box evp-form" role="dialog" aria-modal="true" aria-labelledby="evp-title" autocomplete="off">
      <div class="evp-top"><b id="evp-title">Getting there</b><small class="notranslate" translate="no">${esc(e.title)}</small></div>
      <div class="evp-body">
        <div class="evp-lbl">Who drives there?</div><div class="evp-chips" data-who="to"></div>
        <div class="evp-lbl">Who drives back?</div><div class="evp-chips" data-who="back"></div>
        ${e.start_time ? `<label class="evp-lbl" for="evp-leave">When to leave</label><div class="evp-leave"><select class="form-input" id="evp-leave"></select><span class="evp-at notranslate" translate="no"></span></div>
          ${e.location ? '<button type="button" class="btn evp-drive">Work out the drive from home</button>' : ''}<div class="evp-say" role="status" hidden></div>` : ''}
        <label class="evp-lbl" for="evp-new">What to bring</label><div class="evp-items"></div>
        <div class="evp-add"><input class="form-input" id="evp-new" maxlength="60" placeholder="Water bottle" enterkeyhint="done"><button type="button" class="btn evp-plus">Add</button></div>
        ${info.repeats ? `<div class="evp-lbl">This event repeats</div><div class="evp-chips evp-scope"><button type="button" data-one="0">Every time</button><button type="button" data-one="1">Only this day</button></div>` : ''}
      </div>
      <div class="app-dialog-btns"><button type="button" class="btn app-dialog-cancel">Cancel</button><button type="submit" class="btn btn-primary app-dialog-ok">Save</button></div></form>`;
    const $ = (s) => el.querySelector(s), chip = (id, name, on, color) => `<button type="button" class="${on ? 'on' : ''} notranslate" translate="no" aria-pressed="${on}" data-id="${esc(id)}">${color ? `<i style="background:${esc(color)}"></i>` : ''}${esc(name)}</button>`;
    function drawWho() {
      for (const k of ['to', 'back']) $(`[data-who="${k}"]`).innerHTML = info.people.map((p) => chip(p.id, p.name, v[k] === p.id, p.color)).join('') + names.map((n) => chip('n:' + n, n, v[k] === 'n:' + n)).join('') + '<button type="button" data-other>Someone else…</button>';
    }
    function drawLeave() {
      const s = $('#evp-leave'); if (!s) return;
      const all = v.leave && !LEAVE.includes(v.leave) ? [...LEAVE, v.leave].sort((a, b) => a - b) : LEAVE;
      s.innerHTML = `<option value="">${esc(T('No time set'))}</option>` + all.map((m) => `<option value="${m}">${esc(lengthText(m))}</option>`).join('');
      s.value = v.leave ? String(v.leave) : '';
      $('.evp-at').textContent = v.leave ? T('Leave at {time}', { time: clock(o.fmt, before(e.start_time, v.leave)) }) : '';
    }
    const drawItems = () => { $('.evp-items').innerHTML = v.bring.map((t, i) => `<span class="evp-tag"><span class="notranslate" translate="no">${esc(t)}</span><button type="button" data-del="${i}" aria-label="Remove">✕</button></span>`).join(''); };
    const drawScope = () => el.querySelectorAll('[data-one]').forEach((b) => { const on = (b.dataset.one === '1') === only; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const addItem = () => { const n = $('#evp-new'), t = n.value.replace(/\s+/g, ' ').trim(); n.value = ''; if (t && v.bring.length < 12 && !v.bring.some((x) => x.toLowerCase() === t.toLowerCase())) { v.bring.push(t); drawItems(); } };
    drawWho(); drawLeave(); drawItems(); drawScope();
    const close = () => { document.removeEventListener('keydown', keys, true); el.remove(); };
    const keys = (k) => { if (k.key === 'Escape' && !document.querySelector('.app-dialog:not(.evp-dialog)')) { k.preventDefault(); k.stopImmediatePropagation(); close(); } };
    document.addEventListener('keydown', keys, true);
    el.addEventListener('click', async (c) => {
      c.stopPropagation();
      if (c.target.closest('.app-dialog-cancel')) return close();
      const b = c.target.closest('button'); if (!b) return;
      const w = b.closest('[data-who]');
      if (w && 'other' in b.dataset) {
        const name = ((await window.appPrompt('Who is driving?', '')) || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!name) return;
        const p = info.people.find((x) => x.name.toLowerCase() === name.toLowerCase()), known = names.find((x) => x.toLowerCase() === name.toLowerCase());
        if (!p && !known) names.push(name);
        v[w.dataset.who] = p ? p.id : 'n:' + (known || name); drawWho();
      } else if (w) { v[w.dataset.who] = v[w.dataset.who] === b.dataset.id ? '' : b.dataset.id; drawWho(); } else if ('del' in b.dataset) { v.bring.splice(Number(b.dataset.del), 1); drawItems(); } else if ('one' in b.dataset) { only = b.dataset.one === '1'; drawScope(); } else if (b.classList.contains('evp-plus')) { addItem(); $('#evp-new').focus(); } else if (b.classList.contains('evp-drive')) {
        const say = $('.evp-say'), show = (t, bad) => { say.hidden = false; say.classList.toggle('bad', !!bad); say.textContent = t; };
        b.disabled = true; show(T('Looking up the drive…'));
        const r = await o.get('/api/event-plans/drive?place=' + encodeURIComponent(e.location)); b.disabled = false;
        if (r && r.drive) { v.leave = r.leave_min; drawLeave(); show(T('About {n} min by car, plus a few to spare.', { n: r.drive })); } else show(T((r && r.error) || 'The map service did not answer. Try again later, or choose the time yourself.'), true);
      }
    });
    el.addEventListener('change', (c) => { if (c.target.id === 'evp-leave') { v.leave = Number(c.target.value) || null; drawLeave(); } });
    el.addEventListener('keydown', (k) => { if (k.key === 'Enter' && k.target.id === 'evp-new') { k.preventDefault(); addItem(); } });
    $('form').addEventListener('submit', async (s) => {
      s.preventDefault(); addItem();
      const ok = $('.app-dialog-ok'); ok.disabled = true;
      const r = await o.send('/api/event-plans', 'PUT', { event_key: key, date: e.date, scope: info.repeats && only ? 'one' : 'all', to: v.to, back: v.back, leave_min: v.leave, bring: v.bring });
      ok.disabled = false;
      if (!r) return;
      close(); if (o.saved) o.saved();
    });
    (document.fullscreenElement || document.getElementById('rotate-wrap') || document.body).appendChild(el);
  }
  window.phqPlan = { line, full, wireTicks, edit, who, keyOf };
})();
