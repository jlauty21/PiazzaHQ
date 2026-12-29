// Help: the guide inside the app. The ? at the top of a phone, "Help" at the bottom of the sidebar on a computer, and More > Help open it over the page you are on, and it starts with
// what belongs to that page. A phone shows it full screen, a computer beside the page, so you can read and do. The text is public/help/<language>.txt (js/shared/help-text.js) and comes
// from the device itself, so it works without internet.
let _help = null;                                                           // the guide in this language, read once
const helpT = (s) => { const i = window.i18n; if (!i || !i.cat) return s; const own = i.cat.exact[s + '<b></b>']; return own ? own.replace('<b></b>', '') : i.t(s); };   // "Home" the page has its own entry in the translations
async function helpLoad() {
  if (_help) return _help;
  const lang = (window.i18n && window.i18n.lang) || 'en';
  const read = async (l) => { const r = await fetch(`/help/${l}.txt`); if (!r.ok) throw new Error('no guide'); return r.text(); };
  _help = phqHelpText.parse(await read(lang).catch(() => read('en')));
  return _help;
}

// Where the person is now, written the way the guide's @go lines are: the page, its tab, or the open page of Settings (the innermost one first).
function helpHere() {
  if (currentTab === 'settings') return [...document.querySelectorAll('#settings-accordion .acc-section.open')].reverse().map((s) => 'settings/' + s.dataset.acc);
  const part = { calendars: () => calendarSubTab, family: () => familySubtab, displays: () => screensSub, photos: () => (photosSubtab() === 'presentations' ? 'presentations' : ''),
    layout: () => ({ profiles: 'layouts', saved: 'layouts' }[layoutSubTab] || layoutSubTab) }[currentTab];
  const sub = part ? part() : '';
  return [currentTab + (sub ? '/' + sub : '')];
}
const helpBeside = () => window.innerWidth >= 1100;                         // the guide stands next to the page, which can be seen and used meanwhile
function helpForHere(topics) {
  const all = topics.flatMap((t) => t.articles), here = helpHere();
  const exact = here.flatMap((h) => all.filter((a) => a.go === h));
  const list = exact.length ? exact : all.filter((a) => a.go.split('/')[0] === currentTab);
  return list.filter((a) => a.topic !== 'start').concat(list.filter((a) => a.topic === 'start')).slice(0, 4);
}

const FAMILY_FLAGS = { chores: '_choresEnabled', todo: '_todoEnabled', shopping: '_shoppingEnabled', reminders: '_remindersEnabled', board: '_messageboardEnabled', meals: '_mealplanEnabled', recipes: '_recipesEnabled' };
const familyOff = (sub) => { const v = window[FAMILY_FLAGS[sub]]; return v === undefined ? !['chores', 'reminders', 'recipes'].includes(sub) : !v; };        // those three are on unless switched off
function helpCanGo(go) { return !!go && !navHidden(go.split('/')[0]); }
function helpGo(go) {
  let [tab, ...rest] = go.split('/'), sub = rest.join('/');
  if (tab === 'family' && familyOff(sub)) { tab = 'settings'; sub = 'Features & Family Hub'; }        // it is still switched off: that is where it is turned on
  if (tab === 'calendars') calendarSubTab = sub;
  if (tab === 'family') { try { localStorage.setItem('family_hub_subtab', sub); } catch { /* it opens on the last one */ } }
  if (tab === 'photos') setPhotosSubtab(sub || 'photos');
  if (tab === 'layout') layoutSubTab = { layouts: 'profiles' }[sub] || sub;
  if (tab === 'settings') _settingsOpenNext = sub;
  if (window.innerWidth < 900) helpClose();
  navBtn(tab).click();
  if (tab === 'displays') { const b = document.querySelector(`[data-screens-sub="${sub}"]`); if (b) b.click(); else screensSub = sub; }
}

let _helpTrail = [], _helpBack = null;                                      // the pages to go back through; what had the focus before
const helpRow = (a, extra) => `<button type="button" class="help-row" data-help="${a.id}"><span><b>${phqHelpText.esc(a.title)}</b>${extra ? `<small>${extra}</small>` : ''}</span>${phqIco('right')}</button>`;
function helpMark(text, query) {                                            // the words that were searched for, marked in a line of text
  const words = phqHelpText.fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return text.split(/(\s+)/).map((w) => (words.some((q) => phqHelpText.fold(w).includes(q)) ? `<mark>${phqHelpText.esc(w)}</mark>` : phqHelpText.esc(w))).join('');
}
function helpShow(view, keepScroll) {
  const topics = _help, body = $('help-body'), arts = topics.flatMap((t) => t.articles), esc = phqHelpText.esc;
  const art = view.article && arts.find((a) => a.id === view.article), topic = view.topic && topics.find((t) => t.id === view.topic);
  $('help-back').hidden = _helpTrail.length < 2;
  $('help-title').textContent = topic ? topic.title : art ? topics.find((t) => t.id === art.topic).title : helpT('Help');
  $('help-search').hidden = !!(art || topic);
  let out = '';
  if (art) {
    const more = topics.find((t) => t.id === art.topic).articles.filter((a) => a !== art);
    out = `<article class="help-text"><h2>${esc(art.title)}</h2>${phqHelpText.html(art, helpT)}</article>
      ${helpCanGo(art.go) && !(helpBeside() && helpHere().includes(art.go)) ? `<button type="button" class="help-go" data-help-go="${esc(art.go)}">${esc(helpT('Take me there'))}${phqIco('right')}</button>` : ''}
      ${more.length ? `<h3>${esc(helpT('More like this'))}</h3><div class="help-list">${more.map((a) => helpRow(a)).join('')}</div>` : ''}`;
  } else if (topic) {
    out = `<div class="help-list">${topic.articles.map((a) => helpRow(a)).join('')}</div>`;
  } else if (view.query) {
    const hits = phqHelpText.search(topics, view.query, helpT).slice(0, 12);
    out = hits.length ? `<div class="help-list">${hits.map((h) => helpRow(h.art, helpMark(h.line, view.query))).join('')}</div>`
      : `<div class="help-none"><p>${esc(helpT('Nothing found. Try another word, or ask us.'))}</p></div>`;
  } else {
    const here = helpForHere(topics);
    out = (here.length ? `<h3>${esc(helpT('For this page'))}</h3><div class="help-list">${here.map((a) => helpRow(a)).join('')}</div>` : '')
      + `<h3>${esc(helpT('All topics'))}</h3><div class="help-topics">${topics.map((t) => `<button type="button" data-help-topic="${t.id}">${phqIco(t.icon)}<span>${esc(t.title)}</span></button>`).join('')}</div>`;
  }
  body.innerHTML = out + (art && art.id === 'ask' ? '' : `<button type="button" class="help-ask" data-help="ask">${phqIco('send')}<span>${esc(helpT('Didn\'t find it? Ask us'))}</span></button>`);
  if (!keepScroll) body.scrollTop = view.top || 0;
}
function helpTo(view) {
  const now = _helpTrail[_helpTrail.length - 1];
  if (now) now.top = $('help-body').scrollTop;
  _helpTrail.push(view); helpShow(view); $('help-title').focus({ preventScroll: true });
}
async function helpOpen(article) {
  const box = $('help');
  if (!box.classList.contains('open')) _helpBack = document.activeElement;
  try { await helpLoad(); } catch { showToast('Could not open the guide. Try again in a moment.'); return; }
  $('help-q').value = ''; _helpTrail = [{}];
  if (article) _helpTrail.push({ article });
  box.classList.add('open'); document.body.classList.add('help-open');
  helpShow(_helpTrail[_helpTrail.length - 1]);
  $('help-title').focus({ preventScroll: true });
}
function helpClose() {
  $('help').classList.remove('open'); document.body.classList.remove('help-open');
  if (_helpBack && _helpBack.isConnected && _helpBack.offsetParent) _helpBack.focus({ preventScroll: true });
}

(function wireHelp() {
  const box = $('help');
  if (!box) return;
  $('help-btn').addEventListener('click', () => (box.classList.contains('open') ? helpClose() : helpOpen()));
  $('help-close').addEventListener('click', helpClose);
  $('help-back').addEventListener('click', () => { _helpTrail.pop(); helpShow(_helpTrail[_helpTrail.length - 1]); $('help-title').focus({ preventScroll: true }); });
  $('help-q').addEventListener('input', () => { _helpTrail = [{ query: $('help-q').value.trim() }]; helpShow(_helpTrail[0]); });
  $('help-search').addEventListener('submit', (e) => { e.preventDefault(); $('help-q').blur(); });                 // Search on a phone's keyboard puts the keyboard away
  $('help-body').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.help) helpTo({ article: b.dataset.help });
    else if (b.dataset.helpTopic) helpTo({ topic: b.dataset.helpTopic });
    else if (b.dataset.helpGo) helpGo(b.dataset.helpGo);
  });
  $('main-tabs').addEventListener('click', () => { const now = _helpTrail[_helpTrail.length - 1]; if (box.classList.contains('open') && !now.query) helpShow(now, true); });      // another page beside the guide: "For this page" follows
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.classList.contains('open') && !document.querySelector('.overlay.open')) helpClose(); });
})();
