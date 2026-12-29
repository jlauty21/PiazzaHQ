'use strict';
// Which of this machine's addresses other devices at home can actually open. A computer often has several: Windows with WSL, Hyper-V or Docker has internal
// networks of its own (172.x) that no phone can reach, and the first one listed is often one of those. The right one is the address used to go to the internet.
// Inside a container none of its own addresses work, only the address people typed to get here, so that one is remembered.
const dgram = require('dgram');
const VIRTUAL = /vethernet|wsl|hyper-?v|docker|^br-|^veth|virbr|virtualbox|vboxnet|vmware|vmnet|podman|^cni|flannel|hassio|zerotier|^zt|^wg\d|wireguard|nordlynx|npcap|loopback/i;
const isTailscale = (name, a) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a) || /tailscale|^tun|^utun/i.test(name);
const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3);

// ifaces: os.networkInterfaces(). routed: the address used to go to the internet, if known.
function pickAddresses(ifaces, routed) {
  const lan = []; let tailscale = null;
  for (const [name, addrs] of Object.entries(ifaces || {})) for (const a of addrs || []) {
    if ((a.family !== 'IPv4' && a.family !== 4) || a.internal || /^169\.254\./.test(a.address)) continue;
    if (isTailscale(name, a.address)) { tailscale = tailscale || a.address; continue; }
    lan.push({ address: a.address, virtual: VIRTUAL.test(name) });
  }
  const best = lan.find((x) => x.address === routed && !x.virtual) || lan.map((x, i) => ({ ...x, i })).sort((x, y) => x.virtual - y.virtual || rank(x.address) - rank(y.address) || x.i - y.i)[0];
  return { lan: best ? best.address : null, tailscale };
}
// The address this machine would use to reach the internet. Nothing is sent: connecting a UDP socket only makes the system choose. (192.0.2.1 is reserved for examples.)
function routedAddress() {
  return new Promise((resolve) => {
    let s; const done = (v) => { try { s.close(); } catch { /* not open */ } resolve(v); };
    try { s = dgram.createSocket('udp4'); s.on('error', () => done(null)); s.connect(9, '192.0.2.1', () => { let a = null; try { a = s.address().address; } catch { /* gone */ } done(a); }); } catch { resolve(null); }
  });
}
// Is this container on a network of its own (the usual "ports:" setup)? Then its interface is one end of a virtual cable: iflink and ifindex differ.
// A macvlan / ipvlan container and one on the host's network have an address that works.
function ownNetwork(fs, ifaces) {
  const names = Object.keys(ifaces || {}).filter((n) => (ifaces[n] || []).some((a) => !a.internal));
  if (!names.length) return true;
  const read = (n, f) => { try { return fs.readFileSync(`/sys/class/net/${n}/${f}`, 'utf8').trim(); } catch { return ''; } };
  return names.every((n) => { const a = read(n, 'iflink'), b = read(n, 'ifindex'); return !!a && !!b && a !== b && !/macvlan|ipvlan/.test(read(n, 'uevent')); });
}
// The Host a browser asked for -> { host, port, tailscale } when it is an address on a home network (or name.local), else null.
function hostSeen(header, own) {
  const m = /^((?:\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+\.local)(?::(\d{1,5}))?$/i.exec(String(header || ''));
  if (!m) return null;
  const host = m[1].toLowerCase(), port = m[2] ? Number(m[2]) : 80;
  if (own.includes(host)) return null;
  if (/\.local$/.test(host)) return { host, port, tailscale: false };
  if (isTailscale('', host)) return { host, port, tailscale: true };
  return rank(host) < 3 ? { host, port, tailscale: false } : null;
}
module.exports = { pickAddresses, routedAddress, ownNetwork, hostSeen };
