'use strict';
// Downloads one picture from a web address an AI assistant gave (its own image generator's link), for custom theme art. The assistant is trusted to make a theme, not to point this
// Pi at things inside the house, so: https only; the address must not be, and must not resolve to, a private, loopback, link-local or Tailscale address (checked again when the
// connection is really made, so a name that changes its answer cannot get past); at most 3 redirects, each checked the same way; a size cap while reading; a time limit.
// Returns a Buffer. Throws an Error whose message is safe to show the assistant. Covered by test/unit/safe-image-fetch.test.js.
const dns = require('dns');
const net = require('net');
let undici = null;
try { undici = require('undici'); } catch { /* a device mid-update may not have it yet: the address is then checked just before connecting instead of during */ }

function privateAddress(addr) {
  if (net.isIPv6(addr)) {
    const a = addr.toLowerCase();
    if (a === '::1' || a === '::' || a.startsWith('fe8') || a.startsWith('fe9') || a.startsWith('fea') || a.startsWith('feb') || a.startsWith('fc') || a.startsWith('fd')) return true;
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    return m ? privateAddress(m[1]) : false;
  }
  const p = String(addr).split('.').map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

// the connection's own name lookup: refuses a private answer, so the check and the connection can never disagree
function guardedLookup(hostname, options, cb) {
  dns.lookup(hostname, { all: true, ...(options || {}) }, (err, addrs) => {
    if (err) return cb(err);
    const list = Array.isArray(addrs) ? addrs : [{ address: addrs, family: 4 }];
    const bad = list.find((x) => privateAddress(x.address));
    if (bad || !list.length) return cb(new Error('That address points inside a home or private network.'));
    if (options && options.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}
const agent = undici ? new undici.Agent({ connect: { lookup: guardedLookup }, headersTimeout: 15000, bodyTimeout: 15000 }) : null;
const lookupPrivate = (host) => new Promise((resolve) => dns.lookup(host, { all: true }, (err, list) => resolve(!!err || !list.length || list.some((x) => privateAddress(x.address)))));

async function fetchImageBytes(rawUrl, maxBytes, opts) {
  const doFetch = (opts && opts.fetch) || (undici ? undici.fetch : fetch);
  let url;
  try { url = new URL(String(rawUrl)); } catch { throw new Error('That is not a web address.'); }
  for (let hop = 0; hop <= 3; hop++) {
    if (url.protocol !== 'https:') throw new Error('Only https:// addresses can be fetched.');
    if (url.username || url.password) throw new Error('The address must not contain a login.');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && privateAddress(host)) throw new Error('That address points inside a home or private network.');
    if (/^(localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i.test(host)) throw new Error('That address points inside a home or private network.');
    if (!agent && !(opts && opts.fetch) && !net.isIP(host) && await lookupPrivate(host)) throw new Error('That address points inside a home or private network.');
    let r;
    try { r = await doFetch(url, { redirect: 'manual', ...(((opts && opts.dispatcher) || agent) ? { dispatcher: (opts && opts.dispatcher) || agent } : {}), headers: { accept: 'image/*', 'user-agent': 'PiazzaHQ-theme-art' }, signal: AbortSignal.timeout(20000) }); }
    catch (e) { throw new Error(/private network/.test(String(e && (e.cause && e.cause.message || e.message))) ? 'That address points inside a home or private network.' : 'Could not download the picture from that address.'); }
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const loc = r.headers.get('location');
      if (!loc) throw new Error('The address redirected nowhere.');
      try { url = new URL(loc, url); } catch { throw new Error('The address redirected somewhere that is not valid.'); }
      continue;
    }
    if (!r.ok) throw new Error(`The address answered ${r.status}.`);
    const declared = Number(r.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error(`The picture is too big (${Math.round(maxBytes / 1048576)} MB at most).`);
    const chunks = []; let total = 0;
    for await (const c of r.body) { total += c.length; if (total > maxBytes) throw new Error(`The picture is too big (${Math.round(maxBytes / 1048576)} MB at most).`); chunks.push(Buffer.from(c)); }
    return Buffer.concat(chunks);
  }
  throw new Error('The address redirected too many times.');
}
module.exports = { fetchImageBytes, privateAddress };
