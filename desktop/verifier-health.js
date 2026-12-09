// On-device verifier health (no silent fallback). The verifier counts as usable only after a self-test passes:
// its program matches this build's pinned SHA-256, its mainnet parameters match their pinned fingerprint, and the
// program runs here and refuses a signing request. Anything else leaves the wallet on the node-checked path with
// the honest label, and a repair is tried in the background at most once an hour, with bounded downloads.
// Plain Node (no Electron), so it is tested directly.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');

const HOUR = 3600_000, BIN_MAX = 25 * 1024 * 1024, PARAMS_MAX = 130 * 1024 * 1024, SELFTEST_MS = 20_000, DOWNLOAD_MS = 20 * 60_000;
const typeKey = (platform = process.platform, arch = process.arch) => ({ win32: 'win', darwin: 'mac', linux: 'linux' }[platform] || platform) + '-' + arch;
const shaFile = file => new Promise((resolve, reject) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex'))); });
/** Fingerprint of a parameters folder: "<sha>  <name>\n" per file, sorted by name, then SHA-256 (as the installers do). */
async function treeOf(dir) { let text = ''; for (const f of fs.readdirSync(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) text += `${await shaFile(path.join(dir, f))}  ${f}\n`; return crypto.createHash('sha256').update(text).digest('hex'); }
/** The program must run on this computer and refuse anything that signs. */
function refusesSigning(bin, timeoutMs = SELFTEST_MS) {
  return new Promise(resolve => { let out = '', done = false; const end = v => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    let child; try { child = spawn(bin, ['api'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { PATH: process.env.PATH || '', SYSTEMROOT: process.env.SYSTEMROOT || '', RUST_BACKTRACE: '0' } }); } catch { return end(false); }
    const t = setTimeout(() => { try { child.kill(); } catch {} end(false); }, timeoutMs);
    const add = d => { if (out.length < 20_000) out += d; }; child.stdout.on('data', add); child.stderr.on('data', add);
    child.on('error', () => end(false)); child.on('close', () => end(out.includes('Operation not allowed')));
    child.stdin.on('error', () => {}); child.stdin.end('{"op":"payment_authorize"}'); });
}
/** Check one verifier folder. Returns { ok, reason }. */
async function checkDir(dir, { pin, paramsTree, exe }) {
  const bin = path.join(dir, exe), art = path.join(dir, 'artifacts');
  try { if (!fs.statSync(bin).isFile() || !fs.statSync(art).isDirectory()) return { ok: false, reason: 'missing' }; } catch { return { ok: false, reason: 'missing' }; }
  if (!pin || !paramsTree) return { ok: false, reason: 'no-pin' };
  if (await shaFile(bin) !== pin) return { ok: false, reason: 'program-changed' };
  if (await treeOf(art) !== paramsTree) return { ok: false, reason: 'parameters-changed' };
  if (!await refusesSigning(bin)) return { ok: false, reason: 'does-not-run' };
  return { ok: true, reason: '' };
}
/** Download to a file with a hard size cap and a pinned SHA-256. Throws on any mismatch; never leaves a partial file. */
async function fetchPinned(fetchFn, url, file, { max, sha, timeoutMs = DOWNLOAD_MS }) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs), tmp = file + '.part';
  try { const r = await fetchFn(url, { signal: ctl.signal, redirect: 'follow', credentials: 'omit', cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status); const len = Number(r.headers.get('content-length') || 0); if (len > max) throw new Error('too large');
    const out = fs.createWriteStream(tmp), h = crypto.createHash('sha256'); let n = 0;
    try { for await (const chunk of r.body) { n += chunk.length; if (n > max) throw new Error('too large'); h.update(chunk); if (!out.write(chunk)) await new Promise(res => out.once('drain', res)); } }
    finally { await new Promise(res => out.end(res)); }
    if (h.digest('hex') !== sha) throw new Error('checksum mismatch'); fs.renameSync(tmp, file);
  } finally { clearTimeout(timer); fs.rmSync(tmp, { force: true }); }
}
const untar = (tgz, into) => new Promise((resolve, reject) => { const c = spawn('tar', ['-xzf', tgz, '-C', into], { stdio: 'ignore', windowsHide: true }); c.on('error', reject); c.on('close', code => code === 0 ? resolve() : reject(new Error('could not unpack'))); });

/**
 * @param {{ bundledDir: string, dataDir: string, pins: object, site: string, fetchFn: Function, now?: () => number, platform?: string, arch?: string }} o
 *   pins = { programs: { 'linux-x64': sha, … }, paramsUrl, paramsSha, paramsTree }
 */
function createVerifierHealth({ bundledDir, dataDir, pins, site, fetchFn, now = Date.now, platform = process.platform, arch = process.arch }) {
  const key = typeKey(platform, arch), exe = platform === 'win32' ? 'paramo1d.exe' : 'paramo1d', pin = String(pins?.programs?.[key] || ''), paramsTree = String(pins?.paramsTree || '');
  const repairedDir = path.join(dataDir, 'verifier-repaired'), stampFile = path.join(dataDir, 'verifier-repair.json');
  let state = { test: 'pending', reason: '', dir: null }, running = null, repairing = null;
  const lastTry = () => { try { return Number(JSON.parse(fs.readFileSync(stampFile, 'utf8')).at) || 0; } catch { return 0; } };
  async function test() {
    for (const dir of [bundledDir, repairedDir]) { const r = await checkDir(dir, { pin, paramsTree, exe }).catch(() => ({ ok: false, reason: 'unreadable' })); if (r.ok) return (state = { test: 'ok', reason: '', dir });
      if (dir === bundledDir) state = { test: r.reason === 'missing' || r.reason === 'no-pin' ? 'missing' : 'failed', reason: r.reason, dir: null }; }
    return state;
  }
  /** Runs the self-test once (again with force). Never throws. */
  const selfTest = (force = false) => { if (running) return running; if (!force && state.test !== 'pending') return Promise.resolve(state); running = test().catch(() => (state = { test: 'failed', reason: 'unreadable', dir: null })).finally(() => { running = null; }); return running; };
  /** Background repair: at most one attempt an hour (remembered across restarts), bounded downloads, pinned files only. */
  function repair() {
    if (repairing) return repairing; if (state.test === 'ok' || state.test === 'pending' || !pin || !pins?.paramsUrl || !pins?.paramsSha) return Promise.resolve(false);
    if (now() - lastTry() < HOUR) return Promise.resolve(false);
    repairing = (async () => {
      try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(stampFile, JSON.stringify({ at: now() })); } catch { return false; }
      const stage = path.join(dataDir, 'verifier-repair-stage');
      try { fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(path.join(stage, 'artifacts'), { recursive: true });
        await fetchPinned(fetchFn, `${site}/downloads/desktop/verifier/${key}/${exe}`, path.join(stage, exe), { max: BIN_MAX, sha: pin });
        if (platform !== 'win32') fs.chmodSync(path.join(stage, exe), 0o755);
        const tgz = path.join(stage, 'params.tgz'); await fetchPinned(fetchFn, pins.paramsUrl, tgz, { max: PARAMS_MAX, sha: pins.paramsSha });
        await untar(tgz, path.join(stage, 'artifacts')); fs.rmSync(tgz, { force: true });
        const r = await checkDir(stage, { pin, paramsTree, exe }); if (!r.ok) throw new Error(r.reason);
        fs.rmSync(repairedDir, { recursive: true, force: true }); fs.renameSync(stage, repairedDir); state = { test: 'ok', reason: '', dir: repairedDir }; return true;
      } catch { fs.rmSync(stage, { recursive: true, force: true }); return false; }
    })().finally(() => { repairing = null; });
    return repairing;
  }
  return { selfTest, repair, state: () => ({ ...state, repairing: Boolean(repairing), offered: Boolean(pin) }), dir: () => state.dir, exe, key };
}
module.exports = { createVerifierHealth, checkDir, treeOf, shaFile, fetchPinned, refusesSigning, typeKey, HOUR, BIN_MAX, PARAMS_MAX };
