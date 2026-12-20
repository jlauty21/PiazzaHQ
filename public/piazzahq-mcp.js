#!/usr/bin/env node
'use strict';
// Piazza HQ for MCP apps that start a local program instead of calling a web address (Claude Desktop, for one).
// It passes what the app sends straight on to your Piazza HQ and hands the answers back. It needs Node 18 or newer and nothing else.
//
//   node piazzahq-mcp.js --url http://192.168.1.20:3000 --key phq_...
//   (or set PIAZZAHQ_URL and PIAZZAHQ_KEY instead of the two options)
//
// Make the key in Piazza HQ under Settings, AI agents. The address is the one you use to open Piazza HQ on your network.
// Apps that can call a web address directly (Claude Code, for one) do not need this file: they use  <address>/api/agent/mcp  with the key.
const readline = require('readline');

const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const base = String(arg('url') || process.env.PIAZZAHQ_URL || '').trim().replace(/\/+$/, '');
const key = String(arg('key') || process.env.PIAZZAHQ_KEY || '').trim();
if (!/^https?:\/\//.test(base) || !key) {
  process.stderr.write('Piazza HQ MCP bridge: give the address and the key, e.g.  node piazzahq-mcp.js --url http://192.168.1.20:3000 --key phq_...\n');
  process.exit(2);
}
if (typeof fetch !== 'function') { process.stderr.write('Piazza HQ MCP bridge: Node 18 or newer is needed.\n'); process.exit(2); }

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const fail = (id, message) => send({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code: -32603, message } });
let pending = 0, closing = false;
const maybeExit = () => { if (closing && pending === 0) process.exit(0); };

async function forward(line) {
  let msg;
  try { msg = JSON.parse(line); } catch { return fail(null, 'That was not JSON.'); }
  pending++;
  try {
    const r = await fetch(base + '/api/agent/mcp', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', authorization: 'Bearer ' + key },
      body: line, signal: AbortSignal.timeout(60000),
    });
    const text = await r.text();
    if (r.status === 202 || !text.trim()) return;                    // a notification: nothing to say back
    let out; try { out = JSON.parse(text); } catch { return fail(msg && msg.id, `Piazza HQ answered ${r.status} with something that is not JSON.`); }
    if (r.status === 401) return fail(msg && msg.id, 'Piazza HQ did not accept the key. Make a new one in Settings, AI agents.');
    if (Array.isArray(out)) out.forEach(send); else send(out);
  } catch (e) {
    fail(msg && msg.id, `Could not reach Piazza HQ at ${base}. Is it on, and is this computer on the same network (or Tailscale)?`);
  } finally { pending--; maybeExit(); }
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', (l) => { if (l.trim()) forward(l.trim()); });
rl.on('close', () => { closing = true; maybeExit(); });
