// Calendar widget, "Days with hours" layout (calLayout 'days'): a column for each day, the hours down the side, every event a block as long as it lasts.
// All-day and multi-day events are bars above the hours; the family with today's chores can stand on top. Settings: calDaysCount 1-7, calDaysStart 'today'|'week'
// (seven days only), calDaysFrom / calDaysTo (hours; an event outside them stretches the day), calDaysPeople.
const CD_MIN = 30;                                                  // an event is drawn at least this many minutes tall
const cdMins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const cdYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const cdTime = (t, ampm) => fmtTime(t, ampm).replace(/:00(?= )/, '');   // 9 am, not 9:00 am; a 24-hour clock keeps its 09:00
function cdWhen(e, ampm) {
  const a = cdTime(e.start_time, ampm);
  if (!e.end_time || e.end_time === e.start_time) return a;
  const b = cdTime(e.end_time, ampm), sfx = (s) => (s.match(/ [ap]m$/i) || [''])[0];
  return `${sfx(a) && sfx(a) === sfx(b) ? a.slice(0, -3) : a} – ${b}`;
}
const cdAllDay = (e) => !e.start_time || !!(e.end_date && e.end_date > e.date);

// Events at the same time stand side by side: each gets a lane, and a group that overlaps shares the width.
function cdLanes(evs) {
  const items = evs.map((e) => {
    const s = Math.min(cdMins(e.start_time), 1440 - CD_MIN), raw = e.end_time ? cdMins(e.end_time) : s + 60;
    return { e, s, end: Math.min(1440, Math.max(raw < s ? 1440 : raw, s + CD_MIN)) };     // an end before the start is after midnight
  }).sort((a, b) => a.s - b.s || b.end - a.end);
  let group = [], groupEnd = -1;
  const close = () => { const n = Math.max(0, ...group.map((x) => x.lane + 1)); group.forEach((x) => { x.lanes = n; }); group = []; };
  for (const it of items) {
    if (it.s >= groupEnd) { close(); groupEnd = -1; }
    const busy = new Set(group.filter((x) => x.end > it.s).map((x) => x.lane));
    it.lane = 0; while (busy.has(it.lane)) it.lane++;
    group.push(it); groupEnd = Math.max(groupEnd, it.end);
  }
  close();
  return items;
}

// The family: everyone with a profile, and the children of the chore chart; a name that is in both is one person.
function cdPeopleHtml() {
  const kids = (state.choreChart && state.choreChart.kids) || [], key = (n) => String(n || '').trim().toLowerCase();
  const people = (state.profiles || []).map((p) => ({ ...p, kid: kids.find((k) => key(k.name) === key(p.name)) }));
  kids.forEach((k) => { if (!people.some((p) => p.kid === k)) people.push({ ...k, kid: k }); });
  return people.map((p) => {
    const chores = (p.kid && p.kid.chores) || [], done = chores.filter((c) => c.done).length, color = /^#[0-9a-f]{3,6}$/i.test(p.color || '') ? p.color : '#4A90D9';
    return `<div class="cd-person" style="background:${hexWithOpacity(color, 20)}"><div class="cd-person-bar" style="width:${chores.length ? Math.round(done / chores.length * 100) : 0}%;background:${hexWithOpacity(color, 45)}"></div>${profileAvatarHtmlD({ ...p, color }, 100)}<span class="cd-person-name">${escapeHtmlD(p.name)}</span>${chores.length ? `<span class="cd-person-n">${done}/${chores.length}</span>` : ''}</div>`;
  }).join('');
}

function renderMiniCalDays(widget) {
  const w = widget || {}, id = w.id, count = Math.min(7, Math.max(1, Number(w.calDaysCount) || 5)), page = id != null ? miniCalOffsets[id] || 0 : 0;
  const first = new Date(), today = todayStr(), colorOn = w.calColorCoding !== false, ampm = w.calAmpmCase;
  if (count === 7 && w.calDaysStart === 'week') first.setDate(first.getDate() - dayIndexForWeekStart(first, w.calWeekStart === '0' || w.calWeekStart === '1' ? Number(w.calWeekStart) : undefined));
  first.setDate(first.getDate() + page * count);
  const days = Array.from({ length: count }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return { d, ds: cdYmd(d) }; });
  const from = days[0].ds, to = days[count - 1].ds;
  const events = filterEventsForWidget(state.events, w).filter((e) => (e.end_date || e.date) >= from && e.date <= to);

  // Bars above the hours, at most three rows; a day with more says how many.
  const rows = [], more = days.map(() => 0);
  const bars = events.filter(cdAllDay).map((e) => ({ e, a: Math.max(0, days.findIndex((x) => x.ds >= e.date)), b: days.reduce((n, x, i) => (x.ds <= (e.end_date || e.date) ? i : n), 0) }))
    .sort((x, y) => x.a - y.a || y.b - x.b).map(({ e, a, b }) => {
      let r = rows.findIndex((end) => end < a);
      if (r < 0) r = rows.length;
      if (r >= 3) { for (let i = a; i <= b; i++) more[i]++; return ''; }
      rows[r] = b;
      return `<div class="cd-bar" data-event-key="${eventDetailKey(e)}" style="grid-row:${r + 1};grid-column:${a + 1}/${b + 2};${colorOn ? eventPillBackgroundStyle(e, w) + eventBlockInk(e, w, true) : ''}">${escapeHtmlD(e.title)}</div>`;
    }).join('') + more.map((n, i) => (n ? `<div class="cd-more" style="grid-row:4;grid-column:${i + 1}">+${n} more</div>` : '')).join('');

  const timed = days.map(({ ds }) => cdLanes(events.filter((e) => !cdAllDay(e) && e.date === ds)));
  const hour = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Math.min(24, Math.max(0, Number(v))) : d);
  let h0 = hour(w.calDaysFrom, 8), h1 = Math.max(h0 + 1, hour(w.calDaysTo, 20));
  timed.flat().forEach((x) => { h0 = Math.min(h0, Math.floor(x.s / 60)); h1 = Math.max(h1, Math.ceil(x.end / 60)); });
  const span = (h1 - h0) * 60, pct = (m) => +((m - h0 * 60) / span * 100).toFixed(3);

  const cols = days.map(({ ds }, i) => `<div class="cd-day${ds === today ? ' today' : ''}" data-date="${ds}">${timed[i].map(({ e, s, end, lane, lanes }) => {
    const owner = e.owner_profile_id != null ? profileByIdD(e.owner_profile_id) : null;
    const loc = widgetShowsLocation(e, w, w.calShowLocation !== false) ? `<div class="cd-ev-loc">${escapeHtmlD(e.location)}</div>` : '';
    return `<div class="cd-ev" data-event-key="${eventDetailKey(e)}" style="top:${pct(s)}%;height:${+((end - s) / span * 100).toFixed(3)}%;left:${+(lane / lanes * 100).toFixed(2)}%;width:${+(100 / lanes).toFixed(2)}%"><div class="cd-ev-in" style="${colorOn ? eventPillBackgroundStyle(e, w) + eventBlockInk(e, w, true) : ''}">${owner ? profileAvatarHtmlD(owner, 100) : ''}<div class="cd-ev-name">${escapeHtmlD(e.title)}</div><div class="cd-ev-when">${cdWhen(e, ampm)}</div>${loc}</div></div>`;
  }).join('')}${ds === today ? '<div class="cd-now"></div>' : ''}</div>`).join('');

  const hours = Array.from({ length: h1 - h0 }, (_, i) => `<div class="cd-hour" style="top:${pct((h0 + i) * 60)}%"><span>${cdTime(`${pad(h0 + i)}:00`, ampm)}</span></div>`).join('');
  const last = days[count - 1].d, fmt = w.calDateFormat || globalDateFormat();
  const label = first.getMonth() === last.getMonth() ? MONTHS[first.getMonth()] : `${monthDayLabel(first, fmt)} – ${monthDayLabel(last, fmt)}`;
  const people = w.calDaysPeople !== false ? cdPeopleHtml() : '';
  return `<div class="w-minical-days" style="--cal-font:calc(${w.calFontPx || 11}px * var(--ui-scale,1));--cd-n:${count};--cd-hours:${h1 - h0}" data-from="${h0 * 60}" data-span="${span}" data-day="${today}"${id != null ? ` data-widget-id="${id}" data-interactive="1"` : ''}>
    <div class="mc-header">${miniCalNavHtml(id, page, `<span class="mc-month">${label}</span><span class="mc-year">${last.getFullYear()}</span>`, 'days')}${id != null ? '<button class="mc-nav-btn cd-add" data-interactive="1" aria-label="Add event">+</button>' : ''}</div>
    ${people ? `<div class="cd-people">${people}</div>` : ''}
    <div class="cd-heads">${days.map(({ d, ds }) => `<div class="cd-head${ds === today ? ' today' : ''}"><span>${DAYS_S[d.getDay()]}</span> <b>${d.getDate()}</b></div>`).join('')}</div>
    ${bars ? `<div class="cd-bars">${bars}</div>` : ''}
    <div class="cd-body"><div class="cd-lines">${hours}</div><div class="cd-cols">${cols}</div></div>
  </div>`;
}

// What fits in a block: name and time on one line in a short one, else the name on as many lines as there is room for, then the time, then the place. Read first, then write.
function fitCalendarDays() {
  document.querySelectorAll('.w-minical-days').forEach((cal) => {
    const body = cal.querySelector('.cd-body'), line = parseFloat(getComputedStyle(cal.querySelector('.cd-lines')).fontSize) * 1.25;
    const every = Math.max(1, Math.ceil(line * 1.15 / (body.clientHeight / (parseFloat(cal.style.getPropertyValue('--cd-hours')) || 12))));
    const evs = [...cal.querySelectorAll('.cd-ev-in')].map((el) => ({ el, h: el.clientHeight, w: el.clientWidth }));
    cal.querySelectorAll('.cd-hour span').forEach((el, i) => { el.style.visibility = i % every ? 'hidden' : ''; });
    evs.forEach(({ el, h, w }) => {
      const lines = Math.floor((h - line * 0.3) / line), loc = el.querySelector('.cd-ev-loc');
      el.classList.toggle('cd-one', lines < 2);
      el.classList.toggle('cd-narrow', w < line * 5.5);
      if (loc) loc.style.display = lines >= 4 ? '' : 'none';
      el.querySelector('.cd-ev-name').style.webkitLineClamp = Math.max(1, lines - 1 - (loc && lines >= 4 ? 1 : 0));
    });
    // A time cut down to a digit or two says something wrong: leave it out.
    evs.map(({ el }) => el.querySelector('.cd-ev-when')).map((el) => [el, el.scrollWidth > el.clientWidth + 1 && el.clientWidth < line * 3]).forEach(([el, cut]) => { el.style.visibility = cut ? 'hidden' : ''; });
  });
  tickCalendarDays();
}
// The line for now moves by itself; a new day is drawn again.
function tickCalendarDays() {
  const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
  document.querySelectorAll('.w-minical-days').forEach((cal) => {
    if (cal.dataset.day !== todayStr() && cal.dataset.widgetId && !editModeActive) { rerenderSingleWidget(cal.dataset.widgetId); return; }
    const el = cal.querySelector('.cd-now'), at = (m - cal.dataset.from) / cal.dataset.span;
    if (el) { el.style.display = at >= 0 && at <= 1 ? '' : 'none'; el.style.top = `${at * 100}%`; }
  });
}
setInterval(tickCalendarDays, 20000);

function wireCalendarDays() {
  if (typeof EMBEDDED_THUMBNAIL !== 'undefined' && EMBEDDED_THUMBNAIL) return;
  document.querySelectorAll('.w-minical-days .cd-add').forEach((b) => {
    if (b._addWired) return;
    b._addWired = true;
    b.addEventListener('click', (e) => { if (editModeActive) return; e.stopPropagation(); openEventAddSheet(); });
  });
}
// Where a long press landed: the day, and the half hour.
function calendarDaysPress(cell, clientY) {
  const cal = cell.closest('.w-minical-days'), r = cell.getBoundingClientRect();
  const m = Number(cal.dataset.from) + (clientY - r.top) / r.height * Number(cal.dataset.span);
  return eaHm(Math.min(23 * 60 + 30, Math.max(0, Math.floor(m / 30) * 30)));
}
