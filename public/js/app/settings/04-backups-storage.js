// Settings, Backup: the weekly automatic copies (src/auto-backup.js) and how full this device is (src/storage.js); plus the notice at the top of the app when it is nearly full.
const bkMB = (mb) => (mb > 0 && mb < 0.95 ? `${Math.max(1, Math.round(mb * 1024))} KB` : mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb < 10 ? Number(mb).toFixed(1) : Math.round(mb)} MB`);
const bkDay = (t) => new Date(t).toLocaleDateString((window.i18n && i18n.lang) || undefined, { weekday: 'short', month: 'short', day: 'numeric' });

// After "Restore": the backup is swapped in while the app restarts, and only the app that comes back knows whether that worked. Waits for it (at most two minutes)
// and says how it went. say(text, bad) writes the line under the button.
async function awaitRestore(say) {
  const from = Date.now(); say('Restoring. The app comes back in a few seconds.');
  while (Date.now() - from < 120000) {
    await new Promise((r) => setTimeout(r, 2000));
    let st = null; try { const r = await fetch('/api/backup/restore', { cache: 'no-store', signal: AbortSignal.timeout(5000) }); if (r.ok) st = await r.json(); } catch { /* still restarting */ }
    if (!st || st.state === 'pending') continue;
    if (st.state === 'failed') { say(st.error || 'The backup could not be restored.', true); return false; }
    say('✓ Backup restored.'); setTimeout(() => window.location.reload(), 1500); return true;
  }
  say('The app has not come back yet. Give it another minute, then open this page again.', true); return false;
}

async function renderAutoBackup(st) {
  const box = $('auto-backup-box'); if (!box) return;
  if (!st) { try { st = await apiFetch('/api/backup/auto'); } catch { st = null; } }
  if (!st || !Array.isArray(st.here)) { box.innerHTML = '<p class="bk-note">Backups could not be loaded. Check your connection and try again.</p>'; return; }
  const row = (f) => `<div class="bk-row"><span class="bk-t"><b>${escapeHtml(bkDay(f.at))}</b><small>${escapeHtml(bkMB(f.size / 1048576))}${f.label ? ` · <span translate="no">${escapeHtml(f.label)}</span>` : ''}</small></span>`
    + `<a class="icon-btn" href="/api/backup/auto/download?${new URLSearchParams({ id: f.id, place: f.place || '' })}" download title="Download" aria-label="Download">${phqIco('down')}</a>${st.mirror ? '' : `<button type="button" class="btn-mini" data-bk-restore="${escapeHtml(f.id)}" data-place="${escapeHtml(f.place || '')}">Restore</button>`}</div>`;
  const all = st.here.concat(st.sticks);
  if (st.mirror) {
    box.innerHTML = `<p class="bk-note">This screen keeps a copy of your main device's newest backup. If the main device ever breaks, download it here and restore it on the new one.</p>${all.length ? all.map(row).join('') : '<p class="bk-note">No copy yet. It arrives after the main device has made its first backup.</p>'}`;
    return;
  }
  const gone = st.place && !st.places.some((p) => p.path === st.place);
  box.innerHTML = `
    <label class="bk-switch"><span class="bk-t"><b>Back up every week</b><small>Events, lists, layouts and settings. The last four are kept.</small></span><input type="checkbox" id="bk-on" ${st.on ? 'checked' : ''}></label>
    ${st.error ? `<p class="bk-note bad">${escapeHtml(st.error)}</p>` : ''}
    ${st.restore && st.restore.state === 'failed' && Date.now() - st.restore.at < 7 * 24 * 3600 * 1000 ? `<p class="bk-note bad">${escapeHtml(st.restore.error)}</p>` : ''}
    ${st.on ? `${st.screens || !st.screensWaiting ? `<p class="bk-note">${phqIco(st.screens ? 'check' : 'bulb')} ${st.screens === 1 ? 'Your other screen keeps a copy too.' : st.screens ? `${st.screens} other screens keep a copy too.` : 'These copies are on this device. Choose a USB stick, or add a second screen, and they survive a broken memory card.'}</p>` : ''}
    ${st.screensWaiting ? `<p class="bk-note">${phqIco('clock')} Another screen has not saved the newest copy yet. It tries again every hour.</p>` : ''}
    <label class="bk-l" for="bk-place">Also copy to a USB stick, with your photos</label>
    <select class="form-input" id="bk-place"><option value="">${st.places.length ? 'No USB stick' : 'No USB stick found'}</option>${st.places.map((p) => `<option translate="no" value="${escapeHtml(p.path)}" ${p.path === st.place ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}${gone ? `<option value="${escapeHtml(st.place)}" selected>Not plugged in right now</option>` : ''}</select>
    ${st.placeError && !gone ? `<p class="bk-note bad">${escapeHtml(st.placeError)}</p>` : st.placeLast && st.place ? `<p class="bk-note">Last copied to the stick on ${escapeHtml(bkDay(st.placeLast))}.</p>` : ''}` : ''}
    ${all.map(row).join('')}
    <button type="button" class="settings-save bk-now" id="bk-now">${phqIco('refresh')} Back Up Now</button><div class="bk-note" id="bk-status" role="status"></div>`;
  const say = (m, bad) => { const el = $('bk-status'); if (el) { el.textContent = m; el.classList.toggle('bad', !!bad); } };
  const put = async (body) => { say('Saving…'); let r = null; try { r = await apiFetch('/api/backup/auto', { method: 'PUT', body: JSON.stringify(body) }); } catch { /* told below */ } if (r && Array.isArray(r.here)) renderAutoBackup(r); else say((r && r.error) || 'Could not save. Check your connection.', true); };
  $('bk-on').addEventListener('change', (e) => put({ on: e.target.checked }));
  if ($('bk-place')) $('bk-place').addEventListener('change', (e) => { say('Copying to the USB stick…'); put({ place: e.target.value }); });
  $('bk-now').addEventListener('click', async () => {
    $('bk-now').disabled = true; say('Making a backup…'); let r = null; try { r = await apiFetch('/api/backup/auto/run', { method: 'POST', body: '{}' }); } catch { /* told below */ }
    if (r && Array.isArray(r.here)) { showToast('Backup made ✓'); renderAutoBackup(r); } else { say((r && r.error) || 'The backup could not be made.', true); $('bk-now').disabled = false; }
  });
  box.querySelectorAll('[data-bk-restore]').forEach((b) => b.addEventListener('click', async () => {
    const f = all.find((x) => x.id === b.dataset.bkRestore && (x.place || '') === b.dataset.place);
    if (!await appConfirm(`Go back to the backup from ${bkDay(f.at)}? Everything changed since then is replaced. A copy of how it is now is kept on the device.`)) return;
    let r = null; try { r = await apiFetch('/api/backup/auto/restore', { method: 'POST', body: JSON.stringify({ id: f.id, place: f.place || '' }) }); } catch { /* told below */ }
    if (r && r.ok) awaitRestore(say); else say((r && r.error) || 'The backup could not be restored.', true);
  }));
}

async function renderStorage(st) {
  const box = $('storage-box'); if (!box) return;
  if (!st) { try { st = await apiFetch('/api/storage'); } catch { st = null; } }
  if (!st || st.free == null) { box.innerHTML = '<p class="bk-note">This device does not say how full it is.</p>'; return; }
  const used = st.total - st.free, pct = Math.min(100, Math.round(used / st.total * 100)), low = st.level !== 'ok';
  box.innerHTML = `<div class="bk-bar ${low ? 'low' : ''}"><i style="width:${pct}%"></i></div><p class="bk-note ${low ? 'bad' : ''}"><b>${escapeHtml(bkMB(st.free))}</b> <span>free of</span> ${escapeHtml(bkMB(st.total))}</p>
    ${low ? '<p class="bk-note">When it is full, changes can no longer be saved.</p>' : ''}
    <div class="bk-uses"><span>Photos</span><b>${escapeHtml(bkMB(st.photos))}</b><span>Backups</span><b>${escapeHtml(bkMB(st.backups))}</b><span>Old update files</span><b>${escapeHtml(bkMB(st.clearable))}</b></div>
    ${st.clearable >= 1 ? `<button type="button" class="settings-save bk-now" id="st-clean">Free up ${escapeHtml(bkMB(st.clearable))}</button>` : low ? '<p class="bk-note">There is nothing the app can clear itself. Delete photos you no longer need, or use a larger memory card.</p>' : ''}`;
  if ($('st-clean')) $('st-clean').addEventListener('click', async () => {
    if (!await appConfirm('Delete files left over from updates? The newest two earlier versions are kept, so you can still go back.')) return;
    $('st-clean').disabled = true; let r = null; try { r = await apiFetch('/api/storage/clean', { method: 'POST', body: '{}' }); } catch { /* told below */ }
    if (r && r.free != null) { showToast(`${bkMB(r.freed)} freed ✓`); renderStorage(r); checkStorageNotice(); } else { showToast('Could not free up space.'); $('st-clean').disabled = false; }
  });
}

// The notice at the top of the app. Closing it hides it for a week, unless it gets worse.
async function checkStorageNotice() {
  let s = null; try { s = await apiFetch('/api/storage?quick=1'); } catch { return; }
  let el = document.getElementById('storage-notice'); const low = s && (s.level === 'low' || s.level === 'very-low');
  let hid = {}; try { hid = JSON.parse(localStorage.getItem('storage_notice_hidden') || '{}'); } catch { /* shown */ }
  if (!low || (hid.level === s.level && Date.now() - hid.at < 7 * 24 * 3600 * 1000)) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'storage-notice'; const reply = document.getElementById('feedback-reply-banner'); reply.parentNode.insertBefore(el, reply); }
  el.innerHTML = `${phqIco('warn')}<button type="button" class="sn-go"><b>Storage almost full</b><small>${escapeHtml(bkMB(s.free))} left. Tap to free up space.</small></button><button type="button" class="sn-x" aria-label="Close">${phqIco('x')}</button>`;
  el.querySelector('.sn-go').addEventListener('click', () => { _settingsOpenNext = 'Storage'; document.querySelector('.tab[data-tab="settings"]').click(); });
  el.querySelector('.sn-x').addEventListener('click', () => { try { localStorage.setItem('storage_notice_hidden', JSON.stringify({ level: s.level, at: Date.now() })); } catch { /* private window */ } el.remove(); });
}
