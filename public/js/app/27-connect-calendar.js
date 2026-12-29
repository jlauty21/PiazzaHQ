// "Connect a calendar": pick the service, then only that service's steps, all in one sheet (Google sign-in, iCloud with an app-specific password, Outlook's published link, or
// any other link). Opened from the Calendar page, from "Getting started" and right after setup when a service was picked there.
const CAL_SERVICES = [
  { id: 'google', name: 'Google Calendar', sub: 'Sign in with Google', tint: '#4285f4' },
  { id: 'icloud', name: 'iCloud', sub: 'iPhone, iPad and Mac', tint: '#8e8e93' },
  { id: 'outlook', name: 'Outlook', sub: 'Outlook.com or Microsoft 365', tint: '#0f6cbd' },
  { id: 'link', name: 'Another calendar', sub: 'A school, a team, or any calendar link', tint: '#e0803a' },
];
const calServiceRows = (attr) => CAL_SERVICES.map((s) => `<button type="button" class="calsvc" ${attr}="${s.id}"><span class="calsvc-ic" style="background:${s.tint}">${phqIco(s.id === 'link' ? 'link' : 'agenda')}</span><span class="calsvc-t"><b>${s.name}</b><small>${s.sub}</small></span></button>`).join('');
const calServiceWire = (root, attr) => root.querySelectorAll(`[${attr}]`).forEach((b) => b.addEventListener('click', () => openConnectCalendar(b.getAttribute(attr))));
const calNextColor = (feeds) => COLORS.find((c) => !(feeds || []).some((f) => f.color === c)) || COLORS[0];

async function openConnectCalendar(service) {
  const s = CAL_SERVICES.find((x) => x.id === service);
  if (!s) {
    showSheet(`<h3 class="calc-h">Which calendar do you use?</h3><div class="calsvc-list">${calServiceRows('data-cal-pick')}</div><button type="button" class="btn calc-later" id="calc-close">Not now</button>`);
    calServiceWire(document, 'data-cal-pick'); $('calc-close').addEventListener('click', closeSheet); return;
  }
  const page = (body) => { showSheet(`<h3 class="calc-h">${s.name}</h3>${body}<div class="calc-status" id="calc-status" role="status"></div><button type="button" class="btn calc-later" id="calc-close">Not now</button>`); $('calc-close').addEventListener('click', closeSheet); };
  const say = (text, bad) => { const el = $('calc-status'); if (el) { el.textContent = text; el.classList.toggle('bad', !!bad); } };
  const open = () => !!$('calc-status');
  // Adds one calendar; true when it is there (also when its first sync failed: then the message says why)
  const add = async (name, url) => {
    let feeds = []; try { feeds = await apiFetch('/api/feeds'); } catch { /* only for the color */ }
    let r = null; try { r = await apiFetch('/api/feeds', { method: 'POST', body: JSON.stringify({ name, url, color: calNextColor(Array.isArray(feeds) ? feeds : []) }) }); } catch { /* told below */ }
    if (!r || r.error) { say((r && r.error) || 'Could not add the calendar. Check your connection.', true); return null; }
    cachedFeeds = null; loadEvents(); if (typeof toggleChecklistItem === 'function') toggleChecklistItem('calendar', true).catch(() => {});
    return r;
  };
  const done = (warning) => {
    page(`<div class="calc-done">${phqIco(warning ? 'warn' : 'check')}<b>${warning ? 'Added, but it could not be read yet' : 'Connected'}</b><p>${warning ? escapeHtml(warning) : 'Its events show up on your screens in a moment and stay up to date.'}</p></div><button type="button" class="btn btn-primary" id="calc-more">Connect another calendar</button>`);
    $('calc-close').textContent = 'Done'; $('calc-more').addEventListener('click', () => openConnectCalendar());
    if ($('calendar-subtab-content') && calendarSubTab === 'feeds') renderCalendarsSubTab();
  };
  const linkForm = (steps) => {
    page(`${steps}<label class="calc-l" for="calc-url">Calendar link</label><input class="form-input" id="calc-url" placeholder="https:// or webcal://" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false">
      <label class="calc-l" for="calc-name">Name</label><input class="form-input" id="calc-name" placeholder="e.g. Family, Work, Sarah"><button type="button" class="btn btn-primary" id="calc-go">Add Calendar</button>`);
    $('calc-go').addEventListener('click', async () => {
      const url = $('calc-url').value.trim().replace(/^webcal:\/\//i, 'https://'), name = $('calc-name').value.trim() || s.name;
      if (!/^https?:\/\/.+/i.test(url)) { say('Paste the calendar link first. It starts with https:// or webcal://.', true); return; }
      if (/^https?:\/\/calendar\.google\.com\//i.test(url) && !/\/ical\/|\.ics$/i.test(url)) { say('This link opens Google Calendar in a browser. Go back and choose Google Calendar instead: no link needed.', true); return; }
      $('calc-go').disabled = true; say('Adding…'); const r = await add(name, url);
      if (r) done(r.sync_warning); else if ($('calc-go')) $('calc-go').disabled = false;
    });
  };
  if (service === 'link') return linkForm('<p class="calc-p">Look for "subscribe", "export" or "iCal" on the calendar\'s website, and copy that link.</p>');
  if (service === 'outlook') return linkForm(`<ol class="calc-steps"><li>On a computer, open <b>outlook.com</b> and go to <b>Settings → Calendar → Shared calendars</b>.</li><li>Under <b>Publish a calendar</b>, pick your calendar, choose <b>Can view all details</b>, and press <b>Publish</b>.</li><li>Copy the <b>ICS</b> link and paste it here.</li></ol>`);

  if (service === 'google') {
    let g = null; try { g = await apiFetch('/api/google-settings'); } catch { /* the link way still works */ }
    if (!g || g.error || (!g.google_connected && g.google_client_configured === false)) return linkForm('<ol class="calc-steps"><li>On a computer, open <b>calendar.google.com</b> and go to <b>Settings</b>.</li><li>Pick your calendar on the left and scroll to <b>Secret address in iCal format</b>.</li><li>Copy that address and paste it here.</li></ol>');
    const addMain = async () => { say('Adding…'); const r = await add('Google Calendar', 'google:primary'); if (r) done(r.sync_warning); };
    if (g.google_connected) { page('<p class="calc-p">Your Google account is already connected. This adds its main calendar.</p><button type="button" class="btn btn-primary" id="calc-go">Add my main calendar</button>'); $('calc-go').addEventListener('click', addMain); return; }
    page('<p class="calc-p">A Google page opens. Pick your account and allow access, then come back here.</p><button type="button" class="btn btn-primary" id="calc-go">Sign in with Google</button>');
    $('calc-go').addEventListener('click', async () => {
      const btn = $('calc-go'), tab = window.open('', '_blank');                          // opened during the tap: Safari blocks a window opened later
      btn.disabled = true; let start = null; try { start = await apiFetch('/api/google/connect-start', { method: 'POST', body: '{}' }); } catch { /* told below */ }
      if (!start || !start.auth_url) { if (tab) tab.close(); say((start && start.error) || 'Could not start the connection.', true); btn.disabled = false; return; }
      if (tab) { try { tab.opener = null; } catch { /* fine */ } tab.location.href = start.auth_url; }
      say('Waiting for you to approve…'); const a = document.createElement('a'); a.href = start.auth_url; a.target = '_blank'; a.rel = 'noopener'; a.className = 'calc-link'; a.textContent = 'Open the Google sign-in page'; $('calc-status').append(document.createElement('br'), a);
      const until = Date.now() + 15 * 60 * 1000;
      const poll = async () => {
        if (!open() || !btn.isConnected) return;                                        // closed, or another page of this sheet
        if (Date.now() > until) { say('Timed out. Tap the button to try again.', true); btn.disabled = false; return; }
        let r = null; try { r = await apiFetch('/api/google/connect-poll', { method: 'POST', body: JSON.stringify({ state: start.state }) }); } catch { /* try again */ }
        if (!r || r.status === 'pending') { setTimeout(poll, 3000); return; }
        if (r.status === 'connected') { addMain(); return; }
        say(r.status === 'denied' ? 'Access was not granted in the Google prompt.' : (r.error || 'Something went wrong. Please try again.'), true); btn.disabled = false;
      };
      setTimeout(poll, 3000);
    });
    return;
  }

  // iCloud: Apple has no sign-in button for calendars, so an app-specific password it is
  let c = null; try { c = await apiFetch('/api/caldav-settings'); } catch { /* asked below */ }
  const pick = async (list) => {
    let feeds = []; try { feeds = await apiFetch('/api/feeds'); } catch { /* none marked */ }
    const have = new Set((Array.isArray(feeds) ? feeds : []).map((f) => f.url));
    page(`<p class="calc-p">Which calendars do you want to show?</p><div class="calc-picks">${list.map((x, i) => `<label><input type="checkbox" data-i="${i}" ${have.has('icloud:' + x.url) ? 'checked disabled' : ''}><span>${escapeHtml(x.name)}</span></label>`).join('')}</div><button type="button" class="btn btn-primary" id="calc-go">Add Calendar</button>`);
    $('calc-go').addEventListener('click', async () => {
      const ids = [...document.querySelectorAll('.calc-picks input:checked:not(:disabled)')].map((x) => list[Number(x.dataset.i)]);
      if (!ids.length) { say('Pick at least one calendar.', true); return; }
      $('calc-go').disabled = true; say('Adding…'); let warning = '', ok = 0;
      for (const x of ids) { const r = await add(x.name, 'icloud:' + x.url); if (r) { ok++; warning = warning || r.sync_warning || ''; } }
      if (ok) done(warning); else if ($('calc-go')) $('calc-go').disabled = false;
    });
  };
  const saved = !!(c && c.icloud_username && c.icloud_app_password_set);
  page(`<ol class="calc-steps"><li>Open <a href="https://account.apple.com/account/manage" target="_blank" rel="noopener">account.apple.com</a> and sign in.</li><li>Choose <b>App-Specific Passwords</b> and make one for Piazza HQ.</li><li>Enter it here. It is not your normal Apple password, and it stays on your device.</li></ol>
    <label class="calc-l" for="calc-user">Apple ID</label><input class="form-input" id="calc-user" type="email" autocapitalize="none" autocorrect="off" autocomplete="off" value="${escapeHtml((c && c.icloud_username) || '').replace(/"/g, '&quot;')}">
    <label class="calc-l" for="calc-pass">App-specific password</label><input class="form-input" id="calc-pass" type="password" autocomplete="off" placeholder="${saved ? 'Saved. Leave empty to keep it.' : 'xxxx-xxxx-xxxx-xxxx'}">
    <button type="button" class="btn btn-primary" id="calc-go">Find my calendars</button>`);
  $('calc-go').addEventListener('click', async () => {
    const username = $('calc-user').value.trim(), app_password = $('calc-pass').value.trim();
    if (!username || (!app_password && !saved)) { say('Apple ID and app-specific password are both required.', true); return; }
    $('calc-go').disabled = true; say('Looking…'); let r = null;
    try { r = await apiFetch('/api/caldav/discover', { method: 'POST', body: JSON.stringify({ username, app_password }) }); } catch { /* told below */ }
    const list = r && r.ok && Array.isArray(r.calendars) ? r.calendars.filter((x) => x && x.url && x.name) : null;
    if (!open()) return;
    if (!list || !list.length) { say(list ? 'iCloud answered, but no calendars were found.' : (r && r.error) || 'Could not reach iCloud. Check your connection.', true); $('calc-go').disabled = false; return; }
    try { await apiFetch('/api/caldav-settings', { method: 'PUT', body: JSON.stringify({ icloud_username: username, icloud_app_password: app_password, icloud_calendars: list }) }); } catch { /* adding says so */ }
    pick(list);
  });
}

// Setup remembers the service picked there; the app opens on it once setup is done.
function connectCalendarAfterSetup() {
  let s = ''; try { s = localStorage.getItem('phqConnectCalendar') || ''; localStorage.removeItem('phqConnectCalendar'); } catch { /* private window */ }
  if (s) openConnectCalendar(s);
  return !!s;
}
