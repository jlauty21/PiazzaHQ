// The shared theme library, control-app side, inside the theme studio: browse themes other households shared and add one with a tap (it is only colors, a background and a few
// shapes, so there is nothing to download), and share one of your own. Server side: src/theme-library.js (this box) and the library on piazzahq.com.
let _tl = null;      // { q, mood, status, themes }

async function tlShow() {
  _ts.view = 'lib';
  $('ts-title').textContent = 'Theme library';
  tsSetBody('<div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div>');
  const st = await apiFetch('/api/theme-library/status').catch(() => ({ available: false }));
  if (!st || !st.available) {
    tsSetBody(`<p style="font-size:13px;color:var(--muted)">The theme library is not available right now. Check your internet connection and try again in a little while.</p>
      <div style="margin-top:12px"><button type="button" id="ts-back" style="${tsBtn()}">Back to my themes</button></div>`);
    return;
  }
  _tl = { q: (_tl && _tl.q) || '', mood: (_tl && _tl.mood) || '', status: st, themes: [] };
  tlDraw(true);
}
async function tlDraw(fetchNow) {
  const body = `
    <p style="font-size:12.5px;color:var(--muted);margin:0 0 10px">Themes shared by other households. Adding one puts it in My themes, where you can use it, change it or delete it.${_tl.status.count ? ` <span>${_tl.status.count} shared so far.</span>` : ''}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <input class="form-input" id="tl-q" placeholder="Search by name" value="${escapeHtml(_tl.q)}" style="flex:1 1 160px">
      <select class="form-input" id="tl-mood" style="width:auto"><option value="">Dark and light</option><option value="dark"${_tl.mood === 'dark' ? ' selected' : ''}>Dark</option><option value="light"${_tl.mood === 'light' ? ' selected' : ''}>Light</option></select>
      <button type="button" id="tl-go" style="${tsBtn()}">Search</button>
    </div>
    <div id="tl-list" style="display:flex;flex-direction:column;gap:8px;max-height:340px;overflow-y:auto"><div style="color:var(--muted);font-size:13px">Loading…</div></div>
    <div id="tl-msg" style="font-size:12.5px;color:var(--muted);min-height:18px;margin-top:8px"></div>
    <div style="margin-top:8px"><button type="button" id="ts-back" style="${tsBtn()}">Back to my themes</button></div>`;
  if (fetchNow !== false) tsSetBody(body);
  const qs = new URLSearchParams(); if (_tl.q) qs.set('q', _tl.q); if (_tl.mood) qs.set('mood', _tl.mood);
  const r = await apiFetch('/api/theme-library/themes?' + qs.toString()).catch(() => null);
  const list = $('tl-list'); if (!list) return;
  if (!r || r.error) { list.innerHTML = `<div style="font-size:13px;color:var(--muted)">${escapeHtml((r && r.error) || 'Could not load the library. Try again in a little while.')}</div>`; return; }
  _tl.themes = r.themes || [];
  list.innerHTML = _tl.themes.length ? _tl.themes.map((t) => `
    <div class="tl-row" data-id="${escapeHtml(t.id)}" style="display:flex;gap:10px;align-items:center;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:8px 10px">
      <div style="width:52px;height:44px;border-radius:9px;flex:0 0 auto;background:${ThemeRecipe.swatchCss(t.recipe)}"></div>
      <div style="flex:1 1 auto;min-width:0">
        <div style="font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(t.name)}</div>
        <div style="font-size:12px;color:var(--muted)">by ${escapeHtml(t.author || 'a household')}${t.location ? ' from ' + escapeHtml(t.location) : ''}${t.added ? ' · added ' + t.added + (t.added === 1 ? ' time' : ' times') : ''}</div>
      </div>
      <button type="button" class="tl-add" style="${tsBtn('main')}">Add</button>
      <button type="button" class="tl-report" style="${tsBtn()}" title="Tell us this theme should not be here">Report</button>
    </div>`).join('') : '<div style="font-size:13px;color:var(--muted)">No themes found. Try fewer words, or share your own.</div>';
}

// ── share one of my own ─────────────────────────────────────────────────────────────────────
function tlShareForm(t) {
  _ts.view = 'share';
  $('ts-title').textContent = 'Share “' + t.name + '”';
  const remembered = (() => { try { return JSON.parse(localStorage.getItem('themeShareWho') || '{}'); } catch { return {}; } })();
  tsSetBody(`
    <p style="font-size:12.5px;color:var(--muted);margin:0 0 10px">Sharing sends only the theme itself: its name, colors, background style and shapes. Nothing about your family, your calendar or your photos.</p>
    <div class="settings-row"><label>Name shown with it <span style="color:var(--muted);font-weight:400">(optional)</span></label><input class="form-input" id="tl-author" maxlength="40" value="${escapeHtml(t.library_author || remembered.name || '')}" placeholder="A Piazza HQ household"></div>
    <div class="settings-row"><label>Where from <span style="color:var(--muted);font-weight:400">(optional)</span></label><input class="form-input" id="tl-where" maxlength="60" value="${escapeHtml(t.library_location || remembered.where || '')}" placeholder="Ohio"></div>
    <div id="tl-terms" style="font-size:12.5px;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin:8px 0">Loading…</div>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:13px"><input type="checkbox" id="tl-accept" style="margin-top:3px"> <span>I confirm this</span></label>
    <div id="tl-msg" style="font-size:12.5px;color:var(--muted);min-height:18px;margin-top:8px"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" id="tl-share-go" style="${tsBtn('main')}">Share this theme</button><button type="button" id="ts-back" style="${tsBtn()}">Cancel</button></div>`);
  _tl = _tl || {}; _tl.sharing = t;
  apiFetch('/api/theme-library/status').then((st) => {
    const box = $('tl-terms'); if (!box) return;
    if (!st || !st.available) { box.textContent = 'The theme library is not available right now. Try again in a little while.'; $('tl-share-go').disabled = true; return; }
    box.textContent = st.terms_text; _tl.termsVersion = st.terms_version;
  }).catch(() => { const box = $('tl-terms'); if (box) box.textContent = 'The theme library is not available right now.'; });
}

(function wireThemeLibrary() {
  const overlay = $('theme-studio-overlay');
  if (!overlay) return;
  overlay.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t || !_ts) return;
    const msg = () => $('tl-msg');
    if (t.id === 'ts-library') return tlShow();
    if (t.id === 'tl-go') { _tl.q = $('tl-q').value.trim(); _tl.mood = $('tl-mood').value; return tlDraw(false); }
    if (t.classList.contains('tl-add')) {
      const id = t.closest('.tl-row').dataset.id; t.disabled = true; msg().textContent = 'Adding…';
      const r = await apiFetch('/api/theme-library/themes/' + encodeURIComponent(id) + '/add', { method: 'POST', body: '{}' });
      if (r && r.id) { cachedDisplays = null; msg().textContent = `Added “${r.name}” to My themes.`; t.textContent = 'Added'; return; }
      t.disabled = false; msg().textContent = (r && r.error) || 'Could not add it. Try again.'; return;
    }
    if (t.classList.contains('tl-report')) {
      const id = t.closest('.tl-row').dataset.id;
      const why = await appPrompt('What is wrong with this theme? (for example: its name uses somebody else\'s brand)');
      if (why === null) return;
      const r = await apiFetch('/api/theme-library/themes/' + encodeURIComponent(id) + '/report', { method: 'POST', body: JSON.stringify({ reason: /brand|name|copyright|trademark|disney|marvel/i.test(why) ? 'copyright' : 'other', note: why }) });
      msg().textContent = r && r.ok ? 'Thanks, it has been reported.' : ((r && r.error) || 'Could not send the report. Try again.'); return;
    }
    if (t.classList.contains('ts-share')) {
      const id = Number(t.closest('.ts-row').dataset.id); const th = (_ts.list || []).find((x) => x.id === id); if (th) return tlShareForm(th); return;
    }
    if (t.classList.contains('ts-unshare')) {
      const id = Number(t.closest('.ts-row').dataset.id);
      if (!await appConfirm('Stop sharing this theme? It is removed from the library. Households that already added it keep their copy.')) return;
      const r = await apiFetch(`/api/theme-recipes/${id}/share`, { method: 'DELETE' });
      showToast(r && r.ok ? 'No longer shared' : ((r && r.error) || 'Could not stop sharing. Try again.')); return tsShowList();
    }
    if (t.classList.contains('ts-reshare')) {
      const id = Number(t.closest('.ts-row').dataset.id);
      const r = await apiFetch(`/api/theme-recipes/${id}/share`, { method: 'PUT', body: '{}' });
      showToast(r && r.ok ? 'Shared copy updated' : ((r && r.error) || 'Could not update. Try again.')); return tsShowList();
    }
    if (t.id === 'tl-share-go') {
      const th = _tl.sharing; if (!th) return;
      if (!$('tl-accept').checked) { msg().textContent = 'Tick the box to confirm first.'; return; }
      const who = { name: $('tl-author').value.trim(), where: $('tl-where').value.trim() };
      t.disabled = true; msg().textContent = 'Sharing…';
      const r = await apiFetch(`/api/theme-recipes/${th.id}/share`, { method: 'POST', body: JSON.stringify({ author_name: who.name, author_location: who.where, terms_accepted: true }) });
      if (r && r.ok) { try { localStorage.setItem('themeShareWho', JSON.stringify(who)); } catch { /* private mode */ } showToast('Shared. Thank you!'); return tsShowList(); }
      t.disabled = false; msg().textContent = (r && r.error) || 'Could not share it. Try again in a little while.';
    }
  });
})();
