'use strict';
// "Download support log" (Settings → Version & License). Markus (Dec 2026) had to open the Raspberry Pi's command prompt to read the log when the screen came back on by itself;
// this makes the same record a button in the app, on any install (a Pi, Windows, Docker).
//  - capture() keeps the last lines this app wrote to its own output (console.log / warn / error) in memory, so there is something to hand over even where there is no system journal.
//  - On a Raspberry Pi the system journal of the last 24 hours is added when it can be read.
//  - redact() takes out anything that looks like a password, key, token or address before the text leaves the device.
// The file is built when asked for and never stored. Covered by test/unit/support-log.test.js and test/api/support-log.test.js.
const os = require('os');
const { execFile } = require('child_process');

const MAX_LINES = 3000, MAX_LINE = 600;
const ring = [];
let installed = false;

function push(level, args) {
  try {
    const text = args.map((a) => {
      if (typeof a === 'string') return a;
      if (a && a.stack) return String(a.stack).split('\n').slice(0, 4).join(' | ');
      try { return JSON.stringify(a); } catch { return String(a); }
    }).join(' ');
    ring.push(new Date().toISOString() + ' ' + level + ' ' + text.replace(/\s*\n\s*/g, ' | ').slice(0, MAX_LINE));
    if (ring.length > MAX_LINES) ring.splice(0, ring.length - MAX_LINES);
  } catch { /* logging must never break the app */ }
}

// Wrap the console once, as early as possible. Everything still goes where it went before.
function capture() {
  if (installed) return;
  installed = true;
  for (const [name, level] of [['log', 'log'], ['info', 'info'], ['warn', 'warn'], ['error', 'err']]) {
    const original = console[name].bind(console);
    console[name] = (...args) => { push(level, args); original(...args); };
  }
}

const SECRET_NAME = '[\\w-]*(?:token|secret|password|passwd|authorization|cookie|license|api[_-]?key|[_-]key|\\bkey|app_pin|\\bpin)[\\w-]*';
function redact(text) {
  return String(text == null ? '' : text)
    .replace(/PICAL-[A-Z0-9-]{6,}/gi, 'PICAL-<key>')
    .replace(/(bearer\s+)[A-Za-z0-9._~+/-]{10,}=*/gi, '$1<removed>')
    .replace(new RegExp('(' + SECRET_NAME + '["\']?\\s*[:=]\\s*["\']?)[^\\s"\',;&}]{2,}', 'gi'), '$1<removed>')
    .replace(/([?&](?:token|key|secret|code|access_token|auth|sig|signature|password)=)[^&\s"']+/gi, '$1<removed>')
    .replace(/[A-Za-z0-9_-]{40,}/g, '<long-value>')
    .replace(/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g, '$1***@$2');
}

function readJournal() {
  return new Promise((resolve) => {
    if (process.platform !== 'linux') return resolve('');
    try {
      execFile('journalctl', ['-u', 'piazzahq', '--since', '24 hours ago', '-n', '3000', '--no-pager', '-o', 'short-iso'], { timeout: 8000, maxBuffer: 6 * 1024 * 1024 }, (err, stdout) => {
        resolve(err ? '' : String(stdout || ''));
      });
    } catch { resolve(''); }
  });
}

async function build({ version, deployment, extra }) {
  const mem = process.memoryUsage();
  const head = [
    'Piazza HQ support log',
    'Created:    ' + new Date().toISOString() + '  (time zone ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || '?') + ')',
    'Version:    ' + version + '   Install: ' + deployment,
    'Node:       ' + process.version + '   System: ' + os.platform() + ' ' + os.release() + ' ' + os.arch(),
    'Uptime:     app ' + Math.round(process.uptime() / 60) + ' min, system ' + Math.round(os.uptime() / 60) + ' min',
    'Memory:     app ' + Math.round(mem.rss / 1048576) + ' MB, system free ' + Math.round(os.freemem() / 1048576) + ' of ' + Math.round(os.totalmem() / 1048576) + ' MB',
    ...(extra || []),
    '',
    'Passwords, keys, tokens and most of each email address are taken out of this file before it is made.',
  ].join('\n');
  const journal = await readJournal();
  const parts = [head, '', '=== Recent activity from the app (oldest first) ===', ring.length ? ring.join('\n') : '(nothing recorded yet since the app started)'];
  if (process.platform === 'linux') parts.push('', '=== System journal, last 24 hours ===', journal.trim() ? journal.trim() : '(the system journal could not be read on this device)');
  return redact(parts.join('\n')) + '\n';
}

function register({ app, version, deployment, extra }) {
  app.get('/api/diagnostics/log', async (req, res) => {
    try {
      const body = await build({ version, deployment, extra: typeof extra === 'function' ? extra() : extra });
      const day = new Date().toISOString().slice(0, 10);
      res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="piazzahq-support-log-' + day + '.txt"', 'Cache-Control': 'no-store' });
      res.send(body);
    } catch (e) { res.status(500).json({ error: 'Could not create the log: ' + e.message }); }
  });
}

module.exports = { capture, redact, build, register, _ring: ring };
