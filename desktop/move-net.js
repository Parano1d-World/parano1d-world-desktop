// Move or sync over Wi-Fi (P1WMV1 §6a, and the desktop-shows-QR addition `P1WMV1:S`): the Desktop Wallet has no
// camera, so it always shows the QR and LISTENS; the phone scans it and connects. This process only carries bytes.
// Every key, code and record is made and checked inside the wallet window (deploy/js/core/move.js), so nothing
// here can read a wallet. Rules (iOS reply, 12 Dec):
//  · listens on one random port, on every interface, but accepts a connection only from a private IPv4 address;
//  · exactly ONE connection per session; a second one is refused, and a non-private one ends the session;
//  · the window must see a valid hello line within 10 seconds or it ends the session ("someone else connected");
//  · a session lasts at most 10 minutes; at most 300 MiB is buffered; nothing is logged or written to disk.
'use strict';
const net = require('net');
const os = require('os');
const crypto = require('crypto');

const PRIVATE = [[10, 8], [172 << 8 | 16, 12], [192 << 8 | 168, 16], [169 << 8 | 254, 16], [100 << 8 | 64, 10]];
function privateV4(ip) {
  const p = String(ip || '').replace(/^::ffff:/, '').split('.');
  if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x) || (x.length > 1 && x[0] === '0') || +x > 255)) return false;
  const v = ((+p[0] << 24) >>> 0) + (+p[1] << 16) + (+p[2] << 8) + +p[3];
  return PRIVATE.some(([n, bits]) => { const base = bits === 8 ? n << 24 : n << 16, mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0; return ((v & mask) >>> 0) === ((base & mask) >>> 0); });
}
const localEndpoints = port => Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal && privateV4(a.address)).map(a => `${a.address}:${port}`).slice(0, 4);

const LIFETIME = 10 * 60_000, MAX_BUF = 300 * 1024 * 1024;
let s = null; // the one live session

function end(reason = 'closed') {
  if (!s) return; const x = s; s = null;
  clearTimeout(x.life); clearTimeout(x.helloTimer); try { x.sock?.destroy(); } catch {} try { x.server.close(); } catch {}
  x.chunks.length = 0; x.state = reason;
}
/** opts are for tests only (the app's route calls listen() with none): stand-in addresses for a machine with no LAN. */
function listen(opts = {}) {
  end('replaced');
  return new Promise((resolve, reject) => {
    const server = net.createServer({ pauseOnConnect: false });
    const x = { id: crypto.randomBytes(12).toString('hex'), server, sock: null, chunks: [], size: 0, state: 'waiting', error: '' };
    server.maxConnections = 1;
    server.on('connection', sock => {
      if (s !== x || x.sock) { sock.destroy(); return; }               // exactly one connection per session
      if (!(opts.acceptFrom || privateV4)(sock.remoteAddress)) { sock.destroy(); x.error = 'A device outside your local network tried to connect. Start again.'; end('refused'); return; }
      x.sock = sock; x.state = 'connected'; sock.setNoDelay(true); server.close(); // stop listening once the phone is in
      // the hello line (ending in \n) must arrive within 10 seconds, or this was not our phone: end the session
      x.helloTimer = setTimeout(() => { if (s === x && !x.sawLine) { x.error = 'Someone else on this network connected. Start again.'; end('refused'); } }, 10_000);
      sock.on('data', d => { if (s !== x) return; if (!x.sawLine && d.includes(10)) { x.sawLine = true; clearTimeout(x.helloTimer); } x.size += d.length; if (x.size > MAX_BUF) { x.error = 'Too much data.'; end('error'); return; } x.chunks.push(d); });
      sock.on('error', () => {}); sock.on('close', () => { if (s === x && x.state === 'connected') x.state = 'peer-closed'; });
    });
    server.on('error', e => { if (s === x) end('error'); reject(e); });
    server.listen(0, '0.0.0.0', () => {
      const port = server.address().port, endpoints = opts.endpoints ? opts.endpoints(port) : localEndpoints(port);
      if (!endpoints.length) { server.close(); reject(new Error('This computer is not on a local network (Wi-Fi or Ethernet).')); return; }
      s = x; x.life = setTimeout(() => { if (s === x) { x.error = 'The 10 minutes ran out. Start again.'; end('expired'); } }, LIFETIME);
      resolve({ session: x.id, endpoints });
    });
  });
}
/** The window's view of the session: new bytes since the last call (taken out of the buffer), and the state. */
function poll(id, max = 4 * 1024 * 1024) {
  if (!s || s.id !== id) return { state: 'closed' };
  const out = []; let n = 0;
  while (s.chunks.length && n < max) { const c = s.chunks[0]; if (n + c.length <= max) { out.push(c); n += c.length; s.chunks.shift(); } else { out.push(c.subarray(0, max - n)); s.chunks[0] = c.subarray(max - n); n = max; } }
  s.size -= n;
  return { state: s.state, error: s.error, data: Buffer.concat(out).toString('base64') };
}
function send(id, b64) {
  if (!s || s.id !== id || !s.sock || s.state !== 'connected') return false;
  const buf = Buffer.from(String(b64 || ''), 'base64'); if (!buf.length || buf.length > 70 * 1024 * 1024) return false;
  s.sock.write(buf); return true;
}
function close(id, reason = 'closed') { if (s && (!id || s.id === id)) end(reason); }

module.exports = { listen, poll, send, close, privateV4, localEndpoints };
