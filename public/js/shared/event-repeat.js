// How a calendar event repeats: the "Repeats" part of an event form, used by the app, the wall display and the tablet page, and the question "only this one, this
// and later ones, or all?" for a change to a repeating event. The rule itself is text in the calendar standard's words ("FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270601",
// see src/event-repeat.js on the server, which checks it and works out the days).
(function () {
  const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], WORK = 'MO,TU,WE,TH,FR';
  const locale = () => (window.i18n && window.i18n.lang) || undefined;
  const at = (d) => new Date(d + 'T12:00:00');
  const weekday = (i, style) => new Date(2023, 0, 1 + i, 12).toLocaleDateString(locale(), { weekday: style });      // Jan 1, 2023 was a Sunday
  const parts = (rule) => Object.fromEntries(String(rule || '').split(';').map((p) => p.split('=')).filter((p) => p.length === 2));
  // "the 2nd Tuesday" of a date: which one it is in its month; the 5th (or a 4th that is also the last) is called the last.
  const nth = (d) => { const day = at(d).getDate(), last = new Date(at(d).getFullYear(), at(d).getMonth() + 1, 0).getDate(); return day + 7 > last ? -1 : Math.ceil(day / 7); };
  const NTH = { 1: 'Every month on the 1st {day}', 2: 'Every month on the 2nd {day}', 3: 'Every month on the 3rd {day}', 4: 'Every month on the 4th {day}', '-1': 'Every month on the last {day}' };

  // Which entry of the list a rule is
  function kindOf(rule, date) {
    const p = parts(rule), n = Number(p.INTERVAL) || 1;
    if (!p.FREQ) return '';
    if (p.FREQ === 'DAILY' && n === 1) return 'daily';
    if (p.FREQ === 'WEEKLY' && n === 1) return p.BYDAY === WORK ? 'workdays' : 'weekly';
    if (p.FREQ === 'WEEKLY' && n === 2) return 'weekly2';
    if (p.FREQ === 'MONTHLY' && n === 1 && !p.BYDAY) return 'monthly';
    if (p.FREQ === 'MONTHLY' && n === 1 && date && p.BYDAY === nth(date) + CODES[at(date).getDay()]) return 'monthday';
    if (p.FREQ === 'YEARLY' && n === 1) return 'yearly';
    return 'own';                                                       // set in Google or on a phone in a way this list does not have: kept as it is
  }

  // box: where the fields go. getDate: the date in the form right now. Returns { set(rule), dateChanged(), value() }.
  function repeatFields(box, getDate, labelClass, inputClass) {
    let days = [], own = '', lastDay = null;
    box.classList.add('rpt');
    box.innerHTML = `<label class="rpt-l ${labelClass || ''}">Repeats</label><select class="rpt-kind ${inputClass || ''}" aria-label="Repeats"></select>
      <div class="rpt-days" role="group" aria-label="On these days" hidden></div>
      <div class="rpt-until" hidden><label class="rpt-l ${labelClass || ''}">Until</label><input type="date" class="${inputClass || ''}" aria-label="Until"><small>Leave empty to repeat without an end.</small></div>`;
    const kind = box.querySelector('.rpt-kind'), chips = box.querySelector('.rpt-days'), until = box.querySelector('.rpt-until'), end = until.querySelector('input');
    const date = () => getDate() || new Date().toLocaleDateString('en-CA');
    function options(sel) {
      const d = at(date()), list = [['', 'Never'], ['daily', 'Every day'], ['workdays', 'Every weekday, Monday to Friday'], ['weekly', 'Every week'], ['weekly2', 'Every 2 weeks'],
        ['monthly', `Every month on day ${d.getDate()}`], ['monthday', NTH[nth(date())].replace('{day}', weekday(d.getDay(), 'long'))], ['yearly', 'Every year']];
      if (own) list.push(['own', 'As set in the other calendar']);
      kind.innerHTML = ''; for (const [v, t] of list) { const o = document.createElement('option'); o.value = v; o.textContent = t; kind.appendChild(o); }
      kind.value = sel;
    }
    function draw() {
      const weekly = kind.value === 'weekly' || kind.value === 'weekly2';
      chips.hidden = !weekly; until.hidden = !kind.value;
      chips.innerHTML = '';
      if (weekly) CODES.forEach((c, i) => {
        const b = document.createElement('button'), on = days.includes(c);
        b.type = 'button'; b.dataset.day = c; b.textContent = weekday(i, 'short'); b.title = weekday(i, 'long'); b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', String(on));
        chips.appendChild(b);
      });
    }
    chips.addEventListener('click', (e) => {
      const c = e.target.dataset && e.target.dataset.day; if (!c) return;
      e.preventDefault(); e.stopPropagation();
      if (days.includes(c)) { if (days.length > 1) days = days.filter((x) => x !== c); } else days = [...days, c];      // one day always stays on
      draw();
    });
    kind.addEventListener('change', () => { if (!days.length) days = [CODES[at(date()).getDay()]]; draw(); });
    return {
      set(rule) {
        const p = parts(rule), k = kindOf(rule, date()), today = CODES[at(date()).getDay()];
        own = k === 'own' ? rule : ''; lastDay = today;
        days = p.FREQ === 'WEEKLY' && p.BYDAY ? p.BYDAY.split(',') : [today];
        end.value = p.UNTIL ? `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}` : '';
        options(k); draw();
      },
      // another date was picked: the weekday follows when it was the only one, and "the 2nd Tuesday" is worked out again
      dateChanged() {
        const today = CODES[at(date()).getDay()];
        if (days.length === 1 && days[0] === lastDay) days = [today]; else if (!days.includes(today) && days.includes(lastDay)) days = days.map((x) => (x === lastDay ? today : x));
        lastDay = today; options(kind.value); draw();
      },
      value() {
        const k = kind.value; if (!k) return '';
        const by = CODES.filter((c) => days.includes(c)).join(','), stop = end.value ? ';UNTIL=' + end.value.replace(/-/g, '') : '';
        if (k === 'own') return own.replace(/;?UNTIL=[^;]*/, '') + stop;
        const d = date();
        return { daily: 'FREQ=DAILY', workdays: 'FREQ=WEEKLY;BYDAY=' + WORK, weekly: 'FREQ=WEEKLY;BYDAY=' + by, weekly2: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=' + by, monthly: 'FREQ=MONTHLY',
          monthday: 'FREQ=MONTHLY;BYDAY=' + nth(d) + CODES[at(d).getDay()], yearly: 'FREQ=YEARLY' }[k] + stop;
      },
      until: () => end.value,
    };
  }
  // What a change to one day of a repeating event is meant for: 'one', 'later', 'all', or null (cancelled). Without `one` the question leaves that answer out.
  function askWhich(verb, one) {
    const all = [['one', 'Only this one'], ['later', 'This and later ones'], ['all', 'All of them']];
    return window.appChoose(verb === 'delete' ? 'This event repeats. Which ones do you want to delete?' : 'This event repeats. Which ones do you want to change?', one === false ? all.slice(1) : all, { danger: verb === 'delete' });
  }
  window.phqRepeat = { fields: repeatFields, ask: askWhich, same: (a, b) => { const n = (r) => { const p = parts(r); return Object.keys(p).sort().map((k) => k + p[k]).join(); }; return n(a) === n(b); }, weekdayOf: (d) => CODES[at(d).getDay()] };
})();
