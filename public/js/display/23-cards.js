// Cards layout: a widget with `card` set is drawn as a card on the fixed card grid (js/shared/card-grid.js, css/display/10-cards.css).
// This file holds what the display needs for it: the class and tint a card gets, snapping a card to the grid after a drag or resize in Live Edit, and the Day card
// (the date and time with today's events beside it).

// The look a widget has: '' (not a card), 'light', 'dark' or 'glass'. `card: true` from an older save counts as light.
function cardLook(w) {
  if (!w || !w.card || w.photoFullscreenBg) return '';
  return (w.card === 'dark' || w.card === 'glass') ? w.card : 'light';
}
const CARD_TINTS = ['sun', 'sky', 'rose', 'lilac', 'mint', 'peach'];
// Put the card classes and tint on a widget's element (and take them off a widget that is not one: an element can be reused).
function cardStyleElement(el, w) {
  const look = cardLook(w);
  if (look) el.classList.add('card', 'card-' + look); else el.classList.remove('card', 'card-light', 'card-dark', 'card-glass');
  if (look && CARD_TINTS.includes(w.cardTint)) el.dataset.tint = w.cardTint; else delete el.dataset.tint;
}

// After a drag or resize in Live Edit: snap a card to whole grid cells and move its element there.
function cardSettleWidget(w, el) {
  if (!cardLook(w) || !window.CardGrid) return false;
  const W = effectiveWidth(), H = effectiveHeight();
  const b = CardGrid.settle({ x: w.x, y: w.y, w: w.w, h: w.h }, W, H);
  w.x = b.x; w.y = b.y; w.w = b.w; w.h = b.h;
  if (el) {
    el.style.left = (b.x / 100 * W) + 'px'; el.style.top = (b.y / 100 * H) + 'px';
    el.style.width = (b.w / 100 * W) + 'px'; el.style.height = (b.h / 100 * H) + 'px';
  }
  return true;
}

// After a card is dropped or resized in Live Edit: two cards never overlap. The ones in the way step aside (CardGrid.place); when there is no room for them the card
// itself goes to the nearest free place instead. Returns true when another card moved.
function cardLiveFix(w) {
  if (!cardLook(w) || !window.CardGrid || !state || !Array.isArray(state.layout)) return false;
  const W = effectiveWidth(), H = effectiveHeight(), g = CardGrid.grid(W, H);
  const cards = state.layout.filter((x) => cardLook(x));
  const cells = cards.map((x) => ({ id: String(x.id), ...CardGrid.cellOf(x, g) }));
  const me = cells.find((c) => c.id === String(w.id));
  if (!me) return false;
  const arr = CardGrid.place(cells, me.id, { c: me.c, r: me.r }, g);
  if (!arr) {
    const others = cards.filter((x) => x !== w).map((x) => ({ x: x.x, y: x.y, w: x.w, h: x.h }));
    Object.assign(w, CardGrid.findFree({ w: w.w, h: w.h }, others, W, H));
    return false;
  }
  let moved = false;
  arr.forEach((c) => {
    const x = cards.find((k) => String(k.id) === c.id);
    if (!x || x === w) return;
    const b = CardGrid.boxOf(c, g);
    if (Math.abs(b.x - x.x) < 0.01 && Math.abs(b.y - x.y) < 0.01 && Math.abs(b.w - x.w) < 0.01 && Math.abs(b.h - x.h) < 0.01) return;
    Object.assign(x, b); moved = true;
    const el = document.querySelector('[data-widget-id="' + c.id + '"]');
    if (el) { el.style.left = (b.x / 100 * W) + 'px'; el.style.top = (b.y / 100 * H) + 'px'; el.style.width = (b.w / 100 * W) + 'px'; el.style.height = (b.h / 100 * H) + 'px'; }
  });
  return moved;
}

// ── Day card ──
// Today's events in time order (all-day first), each marked past / now / coming, with a red "now" line and the time where the moment falls between them.
function dayCardRows(events, nowMs, w) {
  const today = todayStr();
  const startMs = (e) => (e.start_time ? new Date(`${today}T${e.start_time}:00`).getTime() : null);
  const endMs = (e) => (e.end_time && !(e.end_date && e.end_date > e.date) ? new Date(`${today}T${e.end_time}:00`).getTime() : null);
  const list = events.filter((e) => e.date <= today && (e.end_date || e.date) >= today).slice().sort((a, b) => {
    const sa = a.start_time || '', sb = b.start_time || '';
    return sa < sb ? -1 : sa > sb ? 1 : String(a.title).localeCompare(String(b.title));
  });
  const rows = [];
  let nowPlaced = false;
  const nowPill = `<div class="dc-now"><span>${escapeHtmlD(fmtTime(`${pad(new Date(nowMs).getHours())}:${pad(new Date(nowMs).getMinutes())}`))}</span></div>`;
  for (const e of list) {
    const s = startMs(e), en = endMs(e);
    if (!nowPlaced && s !== null && s > nowMs) { rows.push(nowPill); nowPlaced = true; }
    let state = 'soon';
    if (s === null) state = 'allday'; else if (en !== null && en <= nowMs) state = 'past'; else if (s <= nowMs && (en === null || en > nowMs)) state = (en === null && nowMs - s > 3600000) ? 'past' : 'now';
    const time = e.start_time ? `${fmtTime(e.start_time)}${e.end_time && !(e.end_date && e.end_date > e.date) ? ' – ' + fmtTime(e.end_time) : ''}` : (e.end_date && e.end_date > e.date ? 'All day' : 'All day');
    rows.push(`<div class="dc-ev ${state === 'allday' ? '' : state}" data-event-key="${eventDetailKey(e)}" style="--dc-c:${eventPillColor(e, w)}">
      <span class="dc-dot"></span>
      <div><div class="dc-title">${escapeHtmlD(e.title)}</div><div class="dc-time">${escapeHtmlD(time)}</div></div>
    </div>`);
  }
  if (!nowPlaced && list.some((e) => e.start_time)) rows.push(nowPill);   // every timed event is over: the line sits after the last one
  return { rows, count: list.length };
}

function renderDayCard(widget) {
  const w = widget || {};
  const now = new Date();
  const lang = (window.i18n && i18n.lang) || undefined;
  const dateStr = now.toLocaleDateString(lang, { weekday: 'long', month: 'long', day: 'numeric' });
  const fmtOverride = (w.clockTimeFormat && w.clockTimeFormat !== 'default') ? w.clockTimeFormat : null;
  const use24 = fmtOverride ? (fmtOverride === '24') : use24Hour();
  const dataAttr = fmtOverride ? ` data-format="${fmtOverride}"` : '';
  let h = now.getHours(); const m = now.getMinutes();
  const time = use24 ? `${pad(h)}:${pad(m)}` : `${h % 12 || 12}:${pad(m)}<span class="ampm">${h >= 12 ? 'pm' : 'am'}</span>`;
  const { rows, count } = dayCardRows(filterEventsForWidget(state.events, w), now.getTime(), w);
  const base = w.dcFontPx ? ` style="--dc-base:calc(${Number(w.dcFontPx)}px * var(--ui-scale,1))"` : '';
  const title = escapeHtmlD(w.dcTitle || 'Day');
  return `<div class="w-daycard"${base}>
    <div class="dc-left">
      <div><span class="card-chip">${escapeHtmlD(w.dcIcon || '🗓️')} ${title}</span><div class="dc-date">${escapeHtmlD(dateStr)}</div></div>
      <div class="w-clock"${dataAttr}><div class="time">${time}</div></div>
    </div>
    <div class="dc-today">
      <div class="dc-head">Today</div>
      <div class="dc-list">${count ? rows.join('') : '<div class="dc-empty">Nothing scheduled</div>'}</div>
    </div>
  </div>`;
}

// The Day card shows the date and where "now" falls among today's events, so it is redrawn when the minute changes (the clock inside it ticks on its own).
let _dayCardMinute = -1;
function tickDayCards() {
  const cards = document.querySelectorAll('.widget-daycard');
  if (!cards.length) return;
  const minute = Math.floor(Date.now() / 60000);
  if (minute === _dayCardMinute) return;
  _dayCardMinute = minute;
  if (typeof editModeActive !== 'undefined' && editModeActive) return;
  cards.forEach((el) => { try { rerenderSingleWidget(el.dataset.widgetId); } catch (e) { console.error('day card refresh', e); } });
}
setInterval(tickDayCards, 5000);
