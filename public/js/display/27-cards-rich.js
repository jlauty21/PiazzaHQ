// The new look of the Cards layout. A card with `cardSet` (a color set) is drawn with an icon and a color of its own; a card without one looks exactly as it did before.
// Every card of a layout carries the same four fields, so copying, templates and saving need to know nothing new:
//   cardSet   'pastel' | 'warm' | 'ocean' | 'evening'                 the color set (css/display/12-cards-rich.css)
//   cardAuto  true = light by day, dark from sunset to sunrise
//   cardBg    'dawn' | 'sky' | 'sage' | 'dusk' | 'night' | 'photo'    what is behind the cards ('' = the theme's own background)
const CARD_SETS = ['pastel', 'warm', 'ocean', 'evening'];
const CARD_BGS = ['dawn', 'sky', 'sage', 'dusk', 'night', 'photo'];
function cardSet(w) { return cardLook(w) && CARD_SETS.includes(w.cardSet) ? w.cardSet : ''; }

// ── Day and night ──
// Night by today's sunset and sunrise when the weather has them (as local clock times), by its day/night flag when it has only that, by the clock (7 to 19) otherwise.
function cardsNight(now = new Date()) {
  const wx = state && state.weather, d = wx && wx.daily;
  const min = (s) => { const m = /T(\d\d):(\d\d)/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const up = d && min((d.sunrise || [])[0]), down = d && min((d.sunset || [])[0]), t = now.getHours() * 60 + now.getMinutes();
  if (up !== null && up !== undefined && down !== null && down !== undefined && up < down) return t < up || t >= down;
  if (wx && wx.current && (wx.current.is_day === 0 || wx.current.is_day === 1)) return wx.current.is_day === 0;
  return t < 7 * 60 || t >= 19 * 60;
}
// The look a card has right now: the Evening set is always dark, and "dark at night" makes a light card dark.
function cardLookNow(w) {
  const look = cardLook(w);
  if (look !== 'light' || !cardSet(w)) return look;
  return w.cardSet === 'evening' || (w.cardAuto && cardsNight()) ? 'dark' : 'light';
}

// ── What is behind the cards ──
let _cardBgPhoto = '', _cardBgPhotoUrl = '';
function cardsBackground() {
  const el = document.getElementById('card-bg');
  if (!el) return;
  const w = (state && state.layout || []).find((x) => cardSet(x) && CARD_BGS.includes(x.cardBg));
  const name = w ? w.cardBg : '';
  if (el.dataset.bg !== name) el.dataset.bg = name;
  el.classList.toggle('night', !!w && !!w.cardAuto && cardsNight());
  if (name === 'photo') cardsBackgroundPhoto(el); else if (el.style.backgroundImage) { el.style.backgroundImage = ''; _cardBgPhoto = ''; }
}
// One of the household's photos, a different one every hour, blurred ONCE into a small picture: a live CSS blur over the whole screen is too much for an older Pi.
function cardsBackgroundPhoto(el) {
  const list = ((typeof activePhotos === 'function' && activePhotos()) || []).concat(state.photos || []).filter((p) => p && /\.(jpe?g|png|webp)$/i.test(p.filename || ''));
  if (!list.length) return;                                            // no photos: the plain color of [data-bg="photo"]
  const file = list[Math.floor(Date.now() / 3600000) % list.length].filename;
  if (file === _cardBgPhoto) { if (_cardBgPhotoUrl && !el.style.backgroundImage) el.style.backgroundImage = _cardBgPhotoUrl; return; }
  _cardBgPhoto = file; _cardBgPhotoUrl = '';
  const img = new Image();
  img.onload = () => {
    if (_cardBgPhoto !== file) return;
    try {
      const W = 480, H = 480, c = document.createElement('canvas'), g = c.getContext('2d'), z = Math.max(W / img.naturalWidth, H / img.naturalHeight) * 1.15;
      c.width = W; c.height = H; g.filter = 'blur(16px) saturate(1.25)';
      g.drawImage(img, (W - img.naturalWidth * z) / 2, (H - img.naturalHeight * z) / 2, img.naturalWidth * z, img.naturalHeight * z);
      _cardBgPhotoUrl = `url("${c.toDataURL('image/jpeg', 0.8)}")`;
      if (el.dataset.bg === 'photo') el.style.backgroundImage = _cardBgPhotoUrl;
    } catch (e) { console.error('card background', e); }
  };
  img.src = '/uploads/' + encodeURIComponent(file);
}
// Once a minute, and when the layout is drawn: the background, and light or dark when the sun has set or risen.
let _cardsWereNight = null;
function cardsTick() {
  if (!state || !Array.isArray(state.layout)) return;
  cardsBackground();
  const night = cardsNight();
  if (night === _cardsWereNight) return;
  _cardsWereNight = night;
  document.querySelectorAll('#canvas .widget.card').forEach((el) => { const w = state.layout.find((x) => String(x.id) === String(el.dataset.widgetId)); if (w) cardStyleElement(el, w); });
}
setInterval(cardsTick, 30000);

// ── Weather ──
// The sky a weather code means: the weather card's background follows it (css: [data-wx]).
function cardSky(code, isDay) {
  const c = Number(code), n = Number(isDay) === 0 ? '-night' : '';
  if (!Number.isFinite(c)) return '';
  if (c <= 1) return 'clear' + n;
  if (c <= 3) return 'cloudy' + n;
  if (c === 45 || c === 48) return 'fog' + n;
  if (c >= 95) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow' + n;
  return 'rain' + n;
}
// The weather on the Day card: a picture, the temperature and the day's high and low.
function dayCardWeather(w) {
  const wx = weatherForWidget(w);
  if (!wx || !wx.current) return '';
  const cur = wx.current, d = wx.daily || {}, unit = effectiveWxUnit(w), code = cur.weather_code ?? cur.weathercode;
  const hi = d.temperature_2m_max ? formatTemp(d.temperature_2m_max[0], unit) : null, lo = d.temperature_2m_min ? formatTemp(d.temperature_2m_min[0], unit) : null;
  return `<div class="dc-wx"><span class="dc-wx-ic">${weatherSVG(code, cur.is_day)}</span><span class="dc-wx-t">${formatTemp(cur.temperature_2m, unit)}</span><span class="dc-wx-d"><span>${WMO_DESC[code] || ''}</span>${hi !== null && lo !== null ? `<span class="wx-hilo">H ${hi} · L ${lo}</span>` : ''}</span></div>`;
}
// Tomorrow's first events, under today's. Taken out again when today needs the room (cardFit).
function dayCardTomorrow(w) {
  const d = new Date(); d.setDate(d.getDate() + 1);
  const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const list = filterEventsForWidget(state.events, w).filter((e) => e.date <= iso && (e.end_date || e.date) >= iso).sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || ''))).slice(0, 3);
  if (!list.length) return '';
  return `<div class="dc-tom"><div class="dc-head">Tomorrow</div>${list.map((e) => `<div class="dc-ev" data-event-key="${eventDetailKey(e)}" style="--dc-c:${eventPillColor(e, w)}"><span class="dc-dot"></span><div><div class="dc-title">${escapeHtmlD(e.title)}</div><div class="dc-time">${escapeHtmlD(e.start_time ? fmtTime(e.start_time) : 'All day')}</div></div></div>`).join('')}</div>`;
}

// ── Gentle movement ──
// The widgets are redrawn whole, so what is new or newly ticked is found by comparing with the last drawing, and only that moves. Nothing moves on the first drawing.
const _cardRows = new Map();
const CARD_ROWS = '[data-item-id], .cc-item[data-instance-id], .dc-ev[data-event-key]';
const cardsCalm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
function cardMotion(el) {
  const id = el.dataset.widgetId, rows = el.querySelectorAll(CARD_ROWS), was = _cardRows.get(id), now = new Map();
  rows.forEach((r) => { const k = r.dataset.itemId || r.dataset.instanceId || r.dataset.eventKey, done = r.classList.contains('done'); now.set(k, done); if (was && was.size && !cardsCalm()) { if (!was.has(k)) r.classList.add('card-in'); else if (done && !was.get(k)) r.classList.add('card-tick'); } });
  if (rows.length || !el.querySelector('.no-data')) _cardRows.set(id, now);
}
// All of a child's chores done: a little confetti over their panel, once, at the moment the last one is ticked.
const _kidDone = new Map();
function cardCheer(el) {
  el.querySelectorAll('.cc-col[data-kid]').forEach((col) => {
    const k = el.dataset.widgetId + ':' + col.dataset.kid, done = col.classList.contains('cc-alldone'), was = _kidDone.get(k);
    _kidDone.set(k, done);
    if (!done || was !== false || cardsCalm()) return;
    const canvas = document.getElementById('canvas'), box = document.createElement('div');
    // offsets, not getBoundingClientRect: the wall may be turned by CSS
    let x = 0, y = 0; for (let n = col; n && n !== canvas; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    const z = Number(getComputedStyle(col.closest('.w-chorechart')).zoom) || 1;
    box.className = 'card-cheer'; box.style.cssText = `left:${x}px;top:${y}px;width:${col.offsetWidth * z}px;height:${col.offsetHeight * z}px`;
    box.innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--dx:${((i * 53) % 60) - 30}px;--r:${(i * 97) % 720}deg;animation-delay:${(i % 9) * 60}ms;background:${['#5b8def', '#3fb27f', '#f0924c', '#e8709a', '#d9a21b', '#9277e6'][i % 6]}"></i>`).join('');
    canvas.appendChild(box); setTimeout(() => box.remove(), 2800);
  });
}
function cardRich(el) { if (!el.dataset.set) return; cardMotion(el); cardCheer(el); }
// Beside a list's heading: how many things are still to do.
function cardCount(w, items) { const n = items.filter((x) => !x.done).length; return cardSet(w) && n ? ` <span class="card-count">${n}</span>` : ''; }
