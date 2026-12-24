// AI agent access, control-app side: the "AI agents" card in Settings. Keys for assistants such as Claude or ChatGPT, how to connect each one, and what they did lately.
// The server side is src/agent-api.js (keys, REST, OpenAPI, MCP) and src/agent-tools.js (what an assistant can do). Everything here talks to /api/agent-keys.
const AG_LEVELS = [['read', 'Read only'], ['write', 'Read and add'], ['control', 'Read, add and control the wall']];
const agBtn = 'background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:9px;padding:8px 14px;font-size:13px;cursor:pointer;white-space:nowrap';
const agBtnMain = 'background:var(--accent);border:none;border-radius:9px;color:#fff;padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap';
const agCode = 'background:var(--bg,#0f1420);border:1px solid var(--border);border-radius:8px;padding:10px 72px 10px 12px;margin:8px 0;white-space:pre-wrap;word-break:break-all;font-family:monospace;font-size:12px;color:var(--text)';
let _agAreas = [];         // [{ id, label, hint }] from the server: the parts of the house a key can be limited to
let _agEdit = null;          // id of the key whose access is being changed
let _agNew = null;          // { name, key } for the key just made: shown once, then gone

const agWhen = (s) => {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  return isNaN(d) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

// a block of text with its own Copy button
function agCodeBlock(text) {
  return `<div style="position:relative"><div class="ag-code" style="${agCode}">${escapeHtml(text)}</div>
    <button type="button" class="ag-copy" data-text="${escapeHtml(text)}" style="${agBtn};position:absolute;top:14px;right:8px;padding:4px 10px;font-size:12px">Copy</button></div>`;
}

// the "what may it use" tick boxes; `picked` is a list of area ids
function agAreaBoxes(idPrefix, picked) {
  return `<div class="ag-areas" style="display:flex;flex-wrap:wrap;gap:6px 14px">${_agAreas.map((a) => `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer" title="${escapeHtml(a.hint)}">
      <input type="checkbox" class="${idPrefix}" value="${escapeHtml(a.id)}"${picked.includes(a.id) ? ' checked' : ''}> ${escapeHtml(a.label)}</label>`).join('')}</div>`;
}
const agPicked = (cls, root) => [...(root || document).querySelectorAll('.' + cls + ':checked')].map((x) => x.value);
function agScopeText(k) {
  const all = _agAreas.length && k.areas.length >= _agAreas.length;
  if (all) return 'Everything';
  return _agAreas.filter((a) => k.areas.includes(a.id)).map((a) => a.label).join(', ');
}

function agHelp(key) {
  const origin = location.origin;
  const k = key || 'YOUR_KEY';
  const claudeCode = `claude mcp add --transport http piazza-hq ${origin}/api/agent/mcp --header "Authorization: Bearer ${k}"`;
  const desktop = JSON.stringify({ mcpServers: { 'piazza-hq': { command: 'node', args: ['C:\\path\\to\\piazzahq-mcp.js'], env: { PIAZZAHQ_URL: origin, PIAZZAHQ_KEY: k } } } }, null, 2);
  const sum = 'cursor:pointer;font-size:13px;font-weight:600;padding:8px 0';
  return `
    <details style="border-top:1px solid var(--border);margin-top:12px"><summary style="${sum}">Connect Claude Code</summary>
      <p style="font-size:13px;color:var(--muted);margin:4px 0">Run this once, on a computer on your home network or on Tailscale:</p>
      ${agCodeBlock(claudeCode)}
    </details>
    <details style="border-top:1px solid var(--border)"><summary style="${sum}">Connect Claude Desktop</summary>
      <p style="font-size:13px;color:var(--muted);margin:4px 0">Claude Desktop starts a small program instead of calling an address. Save the bridge file below on that computer (it needs Node 18 or newer), then add this to Claude Desktop's settings file and restart it. Use the real path to the file you saved.</p>
      <p style="margin:6px 0"><a href="/piazzahq-mcp.js" download="piazzahq-mcp.js" style="color:var(--accent);font-size:13px;font-weight:600">Download the bridge file</a></p>
      ${agCodeBlock(desktop)}
    </details>
    <details style="border-top:1px solid var(--border)"><summary style="${sum}">Connect ChatGPT or another assistant</summary>
      <p style="font-size:13px;color:var(--muted);margin:4px 0">Any assistant that can call a web address with a key can use Piazza HQ. This address lists everything it can do:</p>
      ${agCodeBlock(origin + '/api/agent/openapi.json')}
      <p style="font-size:13px;color:var(--muted);margin:4px 0">In a ChatGPT custom GPT, add an Action, import that address and choose API key, Bearer, then paste the key.</p>
      <p style="font-size:12.5px;color:var(--muted);margin:8px 0 0;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px">Claude and ChatGPT on the web or in a phone app can only reach addresses on the internet, and Piazza HQ is not reachable from outside your home yet. For now, use an assistant on a computer on your home network or on Tailscale.</p>
    </details>`;
}

function agMarkup(d) {
  const keys = d.keys || [], log = d.log || [];
  _agAreas = d.areas || _agAreas;
  const lvl = (v) => (AG_LEVELS.find((l) => l[0] === v) || AG_LEVELS[0])[1];
  const rows = keys.length ? keys.map((k) => `
      <div class="ag-key" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px">
        <div style="flex:1 1 200px;min-width:0">
          <div style="font-size:14px;font-weight:600">${escapeHtml(k.name)}</div>
          <div style="font-size:12px;color:var(--muted)"><span>${escapeHtml(lvl(k.level))}</span> · <span>May use:</span> ${escapeHtml(agScopeText(k))} · ${k.last_used_at ? `<span>Last used</span> ${escapeHtml(agWhen(k.last_used_at))}` : '<span>Never used</span>'} · <code>${escapeHtml(k.key_hint)}</code></div>
        </div>
        <button type="button" class="ag-change" data-id="${k.id}" style="${agBtn}">Change access</button>
        <button type="button" class="ag-revoke" data-id="${k.id}" data-name="${escapeHtml(k.name)}" style="background:transparent;border:1px solid var(--danger,#e85454);color:var(--danger,#e85454);border-radius:9px;padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer">Revoke</button>
        ${_agEdit === k.id ? `<div class="ag-edit" style="flex:1 1 100%;border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="font-size:13px">Access</label><select class="form-input ag-edit-level" style="max-width:280px">${AG_LEVELS.map(([v, l]) => `<option value="${v}"${v === k.level ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
          ${agAreaBoxes('ag-edit-area', k.areas)}
          <div style="display:flex;gap:8px"><button type="button" class="ag-edit-save" data-id="${k.id}" style="${agBtnMain}">Save</button><button type="button" class="ag-edit-cancel" style="${agBtn}">Cancel</button></div>
        </div>` : ''}
      </div>`).join('') : '<div style="font-size:13px;color:var(--muted)">No keys yet. Make one for each assistant you want to connect.</div>';
  const fresh = _agNew ? `
    <div id="ag-fresh" style="background:var(--bg);border:1px solid var(--accent);border-radius:10px;padding:12px;margin:0 0 12px">
      <div style="font-size:13px;font-weight:600;margin-bottom:6px">Copy this key now. It is not shown again.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="form-input" id="ag-fresh-key" value="${escapeHtml(_agNew.key)}" readonly style="flex:1 1 240px;font-family:monospace;font-size:12px">
      <button type="button" class="ag-copy" data-text="${escapeHtml(_agNew.key)}" style="${agBtnMain}">Copy key</button></div>
    </div>` : '';
  const logRows = log.length ? log.map((l) => `
      <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;font-size:12.5px;padding:4px 0;border-top:1px solid var(--border)">
        <span style="color:var(--muted);flex:0 0 118px">${escapeHtml(agWhen(l.at))}</span>
        <span style="flex:0 0 auto;font-weight:600">${escapeHtml(l.key_name)}</span>
        <code style="flex:0 0 auto">${escapeHtml(l.tool)}</code>
        ${l.ok ? '' : '<span style="color:var(--danger,#e85454)">Refused</span>'}
        <span style="color:var(--muted);flex:1 1 140px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(l.note)}</span>
      </div>`).join('') : '<div style="font-size:13px;color:var(--muted)">Nothing yet.</div>';
  return `
    <p style="font-size:13px;color:var(--muted);margin:0 0 14px">Let an assistant you already use, such as Claude or ChatGPT, read from and add to Piazza HQ: the calendar, shopping list, recipes, meal plan, chores and message board, and show a message on the wall. Make a key for each assistant and give it only the access it needs. An assistant can never delete anything, change settings, or see your PIN, passwords or account keys.</p>
    ${fresh}
    <div class="settings-row"><label>Keys</label><div id="ag-keys" style="display:flex;flex-direction:column;gap:8px">${rows}</div></div>
    <div class="settings-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
      <div style="flex:1 1 150px"><label>Name</label><input class="form-input" id="ag-name" maxlength="40" placeholder="Claude" autocomplete="off"></div>
      <div style="flex:1 1 200px"><label>Access</label><select class="form-input" id="ag-level">${AG_LEVELS.map(([v, l]) => `<option value="${v}"${v === 'write' ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <button type="button" id="ag-make" style="${agBtnMain}">Make key</button>
    </div>
    <div class="settings-row"><label>What it may use</label>
      ${agAreaBoxes('ag-new-area', _agAreas.map((a) => a.id))}</div>
    <div id="ag-msg" style="font-size:12px;color:var(--muted);min-height:16px"></div>
    ${agHelp(_agNew && _agNew.key)}
    <details style="border-top:1px solid var(--border);margin-top:0"><summary style="cursor:pointer;font-size:13px;font-weight:600;padding:8px 0">Recent activity</summary>${logRows}</details>`;
}

async function agDraw() {
  const card = $('s-agent-card');
  if (!card) return;
  const d = await apiFetch('/api/agent-keys');
  if (!d || !Array.isArray(d.keys)) { card.innerHTML = '<span style="font-size:13px;color:var(--muted)">Could not read the keys. Try again in a minute.</span>'; return; }
  // keep which sections were open across a redraw
  const open = [...card.querySelectorAll('details')].map((x) => x.open);
  card.innerHTML = agMarkup(d);
  card.querySelectorAll('details').forEach((x, i) => { if (open[i]) x.open = true; });
  if (_agNew) card.querySelectorAll('details')[0].open = true;
}

async function agCopyText(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); showToast('Copied'); return; } } catch { /* use the older way below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand('copy'); document.body.removeChild(ta);
    showToast(ok ? 'Copied' : 'Could not copy');
  } catch { showToast('Could not copy'); }
}

function agSettingsWire() {
  const card = $('s-agent-card');
  if (!card) return;
  _agNew = null;
  agDraw();
  card.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.classList.contains('ag-copy')) return agCopyText(t.dataset.text || '');
    if (t.classList.contains('ag-revoke')) {
      if (!await appConfirm('This stops that assistant at once. It cannot use Piazza HQ again until you make it a new key. Continue?')) return;
      const r = await apiFetch('/api/agent-keys/' + encodeURIComponent(t.dataset.id), { method: 'DELETE' });
      if (r && r.ok) { _agNew = null; showToast('Key revoked'); } else showToast('Could not revoke. Try again.');
      return agDraw();
    }
    if (t.classList.contains('ag-change')) { _agEdit = Number(t.dataset.id) === _agEdit ? null : Number(t.dataset.id); return agDraw(); }
    if (t.classList.contains('ag-edit-cancel')) { _agEdit = null; return agDraw(); }
    if (t.classList.contains('ag-edit-save')) {
      const box = t.closest('.ag-edit');
      const areas = agPicked('ag-edit-area', box);
      if (!areas.length) { showToast('Pick at least one thing this key may use.'); return; }
      t.disabled = true;
      const r = await apiFetch('/api/agent-keys/' + encodeURIComponent(t.dataset.id), { method: 'PUT', body: JSON.stringify({ level: box.querySelector('.ag-edit-level').value, areas }) });
      if (r && r.ok) { _agEdit = null; showToast('Access changed'); } else { t.disabled = false; showToast((r && r.error) || 'Could not change the access. Try again.'); return; }
      return agDraw();
    }
    if (t.id === 'ag-make') {
      const name = $('ag-name').value.trim();
      if (!name) { $('ag-msg').textContent = 'Give the key a name, such as Claude or ChatGPT.'; $('ag-name').focus(); return; }
      const areas = agPicked('ag-new-area', card);
      if (!areas.length) { $('ag-msg').textContent = 'Pick at least one thing this key may use.'; return; }
      t.disabled = true;
      const r = await apiFetch('/api/agent-keys', { method: 'POST', body: JSON.stringify({ name, level: $('ag-level').value, areas }) });
      if (r && r.key) { _agNew = { name: r.name, key: r.key }; showToast('Key made'); await agDraw(); const f = $('ag-fresh'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest' }); }
      else { t.disabled = false; $('ag-msg').textContent = (r && r.error) || 'Could not make a key. Try again.'; }
    }
  });
}
