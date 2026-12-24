// AI helper, control-app side: the "AI helper" card in Settings (the household's own Anthropic or OpenAI key, kept on this box) and the "Design with AI" box in the layout
// editor (describe a new layout, or restyle the cards you have). The theme description box lives in the theme studio (19-theme-studio.js). Server side: src/ai-assist.js.
const AI_BTN = 'background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:9px;padding:8px 14px;font-size:13px;cursor:pointer';
const AI_BTN_MAIN = 'background:var(--accent);border:none;border-radius:9px;color:#fff;padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer';

// ── Settings card ─────────────────────────────────────────────────────────────────────────────────
async function aiSettingsDraw() {
  const card = $('s-ai-card');
  if (!card) return;
  let st = null;
  try { st = await apiFetch('/api/ai-assist/status'); } catch { st = null; }
  if (!st || st.error || !Array.isArray(st.providers)) { card.innerHTML = '<span style="font-size:13px;color:var(--muted)">Could not read the AI helper settings. Try again in a minute.</span>'; return; }
  card.innerHTML = `
    <p style="font-size:13px;color:var(--muted);margin:0 0 12px">Describe a theme or a layout in your own words and let an AI design it. This uses your own account with the company you pick, so it is billed to you by them (usually a fraction of a cent). Your key stays on this Piazza HQ. Only the words you type are sent to that company, never your calendar, photos, names or addresses.</p>
    <div class="settings-row"><label>AI company</label>
      <select class="form-input" id="ai-provider">${st.providers.map((p) => `<option value="${escapeHtml(p.id)}"${p.id === st.provider ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></div>
    <div class="settings-row"><label>Key</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="form-input" id="ai-key" type="password" autocomplete="off" spellcheck="false" placeholder="${st.has_key ? 'Saved: ' + escapeHtml(st.key_hint) + '. Paste a new one to replace it.' : 'Paste your key'}" style="flex:1 1 260px">
      <button type="button" id="ai-save" style="${AI_BTN_MAIN}">${st.has_key ? 'Save' : 'Save key'}</button>
      ${st.has_key ? `<button type="button" id="ai-remove" style="${AI_BTN};color:var(--danger,#e85454);border-color:var(--danger,#e85454)">Remove key</button>` : ''}</div></div>
    <details style="border-top:1px solid var(--border);margin:0 0 8px"><summary style="cursor:pointer;font-size:13px;font-weight:600;padding:8px 0">Model <span style="color:var(--muted);font-weight:400">(leave as it is unless the company retires it)</span></summary>
      <input class="form-input" id="ai-model" value="${escapeHtml(st.model)}" maxlength="80" autocomplete="off" spellcheck="false"></details>
    <div id="ai-msg" style="font-size:12px;color:var(--muted);min-height:16px">${st.has_key ? 'Ready. Try it in the layout editor: Theme, Make or manage my themes, Describe it.' : 'No key yet.'}</div>`;
}
function aiSettingsWire() {
  const card = $('s-ai-card');
  if (!card) return;
  aiSettingsDraw();
  card.addEventListener('change', (e) => {
    if (e.target.id !== 'ai-provider') return;
    // a key only works with the company that made it: changing the company asks for its key next
    $('ai-key').focus(); $('ai-msg').textContent = 'Paste the key for this company, then Save.';
  });
  card.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const msg = $('ai-msg');
    if (t.id === 'ai-save') {
      const body = { provider: $('ai-provider').value, model: $('ai-model').value.trim() };
      const k = $('ai-key').value.trim();
      if (k) body.api_key = k;
      t.disabled = true;
      const r = await apiFetch('/api/ai-assist/settings', { method: 'PUT', body: JSON.stringify(body) });
      if (r && r.ok) { showToast('AI helper saved'); return aiSettingsDraw(); }
      t.disabled = false; msg.textContent = (r && r.error) || 'Could not save. Try again.';
    }
    if (t.id === 'ai-remove') {
      if (!await appConfirm('Remove the AI key from this Piazza HQ? The AI features stop until you add one again.')) return;
      const r = await apiFetch('/api/ai-assist/settings', { method: 'PUT', body: JSON.stringify({ api_key: '' }) });
      if (r && r.ok) { showToast('Key removed'); return aiSettingsDraw(); }
      msg.textContent = (r && r.error) || 'Could not remove the key. Try again.';
    }
  });
}

// ── "Design with AI" in the layout editor ───────────────────────────────────────────────────────────
let _aiDesign = null;      // { mode, made: { slug, name, orientation } }
async function openAiDesign() {
  _aiDesign = { mode: 'layout', made: null };
  $('ai-design-overlay').classList.add('open');
  aiDesignDraw();
}
async function aiDesignDraw(note) {
  const body = $('aid-body');
  body.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:8px">Loading…</div>';
  let st = null;
  try { st = await apiFetch('/api/ai-assist/status'); } catch { st = null; }
  if (!st || !st.has_key) {
    body.innerHTML = `<p style="font-size:13px;color:var(--muted)">To describe a layout in words, add your own AI key in Settings, under AI helper. It stays on this Piazza HQ.</p>`;
    return;
  }
  const cards = layoutIsCards();
  body.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <button type="button" class="aid-mode" data-mode="layout" style="${AI_BTN};${_aiDesign.mode === 'layout' ? 'border-color:var(--accent);color:var(--accent)' : ''}">A new layout</button>
      <button type="button" class="aid-mode" data-mode="restyle" style="${AI_BTN};${_aiDesign.mode === 'restyle' ? 'border-color:var(--accent);color:var(--accent)' : ''}">Restyle these cards</button>
    </div>
    <p style="font-size:12.5px;color:var(--muted);margin:0 0 8px">${_aiDesign.mode === 'layout'
      ? `Say what you want to see, for example "a kitchen wall with the big clock, today's events, the weather and a shopping list". It makes a NEW layout of cards; the layout you are editing is not changed. Only your words go to ${escapeHtml(st.provider_name)}.`
      : cards ? `Say what style you want, for example "calm and dark, with a different color for each room". The look and color of the cards change. You can undo it.` : 'Restyling needs a Cards layout. Turn on Cards in the toolbar first.'}</p>
    <textarea class="form-input" id="aid-text" rows="3" maxlength="400" placeholder="${_aiDesign.mode === 'layout' ? 'A cozy family wall with the clock, calendar and weather' : 'Soft pastel cards, a different color for each'}" style="width:100%"${_aiDesign.mode === 'restyle' && !cards ? ' disabled' : ''}></textarea>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" id="aid-go" style="${AI_BTN_MAIN}"${_aiDesign.mode === 'restyle' && !cards ? ' disabled' : ''}>${_aiDesign.mode === 'layout' ? 'Design it' : 'Restyle'}</button>
      ${_aiDesign.made ? `<button type="button" id="aid-open" style="${AI_BTN}">Open “${escapeHtml(_aiDesign.made.name)}” in the editor</button>` : ''}</div>
    <div id="aid-msg" style="font-size:12px;color:var(--muted);min-height:16px;margin-top:6px">${escapeHtml(note || '')}</div>`;
}
async function aiDesignGo() {
  const text = $('aid-text').value.trim(), msg = $('aid-msg'), go = $('aid-go');
  if (!text) { msg.textContent = 'Say what you want first.'; return; }
  go.disabled = true; msg.textContent = 'Designing it…';
  if (_aiDesign.mode === 'restyle') {
    const widgets = layoutWidgets.filter((w) => w.type !== 'decoration').map((w) => ({ id: String(w.id), type: w.type, card: w.card, cardTint: w.cardTint }));
    const r = await apiFetch('/api/ai-assist/restyle', { method: 'POST', body: JSON.stringify({ prompt: text, widgets }) });
    go.disabled = false;
    if (!r || r.error) { msg.textContent = (r && r.error) || 'The AI did not answer. Try again in a moment.'; return; }
    if (!r.changes.length) { msg.textContent = 'The AI left every card as it is. Try describing the style differently.'; return; }
    snapshotLayout();
    let n = 0;
    for (const c of r.changes) {
      const w = layoutWidgets.find((x) => String(x.id) === c.id); if (!w) continue;
      if (c.look) w.card = c.look;
      if (c.tint === '') delete w.cardTint; else if (c.tint) w.cardTint = c.tint;
      n++;
    }
    selectedId = null; rebuildCanvas(); renderLayerList(); drawWidgetSettingsPanel(); autoSaveLayout();
    msg.textContent = `Cards restyled: ${n}. Not what you wanted? Close this and tap Undo.`;
    return;
  }
  const r = await apiFetch('/api/ai-assist/layout', { method: 'POST', body: JSON.stringify({ prompt: text, orientation: layoutOrientation }) });
  if (!r || r.error) { go.disabled = false; msg.textContent = (r && r.error) || 'The AI did not answer. Try again in a moment.'; return; }
  // a NEW layout, never over an existing one; a taken name gets a number
  let made = null;
  for (let i = 0; i < 6 && !made; i++) {
    const res = await apiFetch('/api/displays', { method: 'POST', body: JSON.stringify({ name: i ? `${r.name} ${i + 1}` : r.name }) });
    if (res && res.slug) made = res;
  }
  if (!made) { go.disabled = false; msg.textContent = 'Could not make the layout. Try a different description.'; return; }
  const put = await apiFetch(`/api/layouts/${r.orientation}?display=${encodeURIComponent(made.slug)}`, { method: 'PUT', body: JSON.stringify({ widgets: r.widgets }) });
  if (!put || put.error) { go.disabled = false; msg.textContent = (put && put.error) || 'Could not save the layout.'; return; }
  cachedDisplays = null;
  _aiDesign.made = { slug: made.slug, name: made.name, orientation: r.orientation };
  aiDesignDraw(`Made “${made.name}” with ${r.widgets.length} cards. It is saved as a new layout; no screen is showing it yet.`);
}
(function wireAiDesign() {
  const overlay = $('ai-design-overlay');
  if (!overlay) return;
  const close = () => overlay.classList.remove('open');
  $('aid-close-btn').addEventListener('click', close);
  overlay.addEventListener('click', async (e) => {
    if (e.target === overlay) return close();
    const t = e.target.closest('button');
    if (!t) return;
    if (t.classList.contains('aid-mode')) { _aiDesign.mode = t.dataset.mode; return aiDesignDraw(); }
    if (t.id === 'aid-go') return aiDesignGo();
    if (t.id === 'aid-open' && _aiDesign.made) {
      currentDisplaySlug = _aiDesign.made.slug; localStorage.setItem('lastEditedDisplay', currentDisplaySlug);
      layoutOrientation = _aiDesign.made.orientation;
      close(); return renderLayoutEditorSubTab();
    }
  });
})();
