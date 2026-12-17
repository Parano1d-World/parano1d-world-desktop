// Builds the Parano1d World Desktop Wallet downloads from release/ (the same stripped, tested site):
//   deploy/downloads/desktop/{app.asar, icon.png, icon.icns, install.sh, Parano1d-World-Wallet-Windows.zip, version.json}
// The Electron runtime itself is not hosted here: installers fetch the official build from GitHub and check the
// SHA-256 values pinned below (copied from Electron's SHASUMS256.txt for this version).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const req = createRequire(path.join(root, 'tools/desktop-deps/package.json'));
const asar = req('@electron/asar');
const ELECTRON = '45.6.1', APP_VERSION = '1.0.0', SITE = process.env.P1W_DESKTOP_SITE || 'https://parano1dworld.com';
const PINS = { SHA_WIN_X64: 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d', SHA_WIN_ARM64: 'f359c6cd94b73532a42a4d2837994ccf52c45afb59b592dac12279f24476edc9',
  SHA_MAC_ARM64: 'dc75a922132e76691ab5fbbbd35c57faf0f584752ceb047cdb1cd207b3711eec', SHA_MAC_X64: '038b5d278513e9044f99d6848cb6fbe1fdf86665fc6ac620e4f08e8956130352',
  SHA_LINUX_X64: 'c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c', SHA_LINUX_ARM64: '1943c907c218ad10579a0cab7b2a0e19c4ad3c3c0206f571de58b1cdba536213' }; // Electron 45.6.1 (8 Dec peer review: patch-level runtime update), from its official SHASUMS256.txt
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// On-device verifier (the phones' node program, desktop/verifier): one program per computer type, built and live-tested
// on that type (desktop/verifier/bin/<type>/), published here with a pinned SHA-256. Its mainnet parameters (94 MB) come
// from the official paramo1d release, pinned too; PARAMS_TREE is the fingerprint of the unpacked files ("<sha>  <name>"
// lines sorted by name, then SHA-256). A type without a tested program gets '' and installs without the verifier.
const VERIFIER_TYPES = { VERIFIER_LINUX_X64: 'linux-x64/paramo1d', VERIFIER_LINUX_ARM64: 'linux-arm64/paramo1d', VERIFIER_MAC_X64: 'mac-x64/paramo1d', VERIFIER_MAC_ARM64: 'mac-arm64/paramo1d', VERIFIER_WIN_X64: 'win-x64/paramo1d.exe' };
export const VERIFIER_PARAMS = { PARAMS_URL: 'https://github.com/ignotusnemo/paramo1d/releases/download/android-parameters-v2.1/paramo1d-mainnet-parameters-v2.1.tar.gz',
  PARAMS_SHA: '87389c6958d8c8be8fe7db73775884ed9c60fe5ef49bf0806719d957d1711ba7', PARAMS_TREE: '9515c42c722dad4b1f8c31e5c7cf38e8f3c0260902241c37be3d5a300a41bb03' };
export async function buildDesktop({ release = path.join(root, 'release'), out = path.join(root, 'release/downloads/desktop'), site = SITE } = {}) {
  const stage = fs.mkdtempSync('/tmp/p1w-desktop-'), app = path.join(stage, 'app');
  fs.mkdirSync(path.join(app, 'site'), { recursive: true });
  const skip = new Set(['downloads', '_worker.js', '_headers', '_routes.json', 'robots.txt', 'sitemap.xml', 'RELEASE-MANIFEST.json']);
  for (const e of fs.readdirSync(release)) if (!skip.has(e)) fs.cpSync(path.join(release, e), path.join(app, 'site', e), { recursive: true });
  fs.rmSync(path.join(app, 'site', 'merch', 'files'), { recursive: true, force: true }); // print files are for the printer only (40 MB); the app shows previews
  for (const f of ['boot.js', 'main.js', 'package.json', 'mining-local.js', 'mining-service.js', 'mining-paths.js', 'local-ports.js', 'second-copy.js', 'verifier-health.js', 'net-limits.js', 'move-net.js', 'keystore.js', 'site-window.js', 'site-preload.js', 'approve-preload.js']) fs.copyFileSync(path.join(root, 'desktop', f), path.join(app, f));
  fs.copyFileSync(path.join(root, 'rig-companion', 'kit-verify.mjs'), path.join(app, 'kit-verify.mjs'));
  // The mining dashboard the Mac/Linux background service runs (mining-service.js), covered by the app.asar pin.
  fs.mkdirSync(path.join(app, 'rig-companion'), { recursive: true });
  for (const f of ['agent.mjs', 'remote.mjs', 'telemetry.mjs', 'miner-install.mjs', 'hardware.mjs', 'diagnose.mjs', 'kit-verify.mjs', 'kit-public-key.pem', 'dashboard.html', 'dashboard.js', 'dashboard.css', 'qr.js', 'mining-emblem-128.png', 'mining-wordmark.webp', 'favicon.ico']) fs.copyFileSync(path.join(root, 'rig-companion', f), path.join(app, 'rig-companion', f));
  // Build id = fingerprint of the bundled site files; the app compares it with the published version.json to say
  // when an update is available.
  const walkAll = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walkAll(path.join(d, e.name)) : [path.join(d, e.name)]);
  const siteDir = path.join(app, 'site'), idHash = crypto.createHash('sha256');
  for (const f of walkAll(app).sort()) idHash.update(path.relative(app, f) + '\0').update(fs.readFileSync(f)); // site + app code + dashboard
  const BUILD = idHash.digest('hex').slice(0, 16);
  // Pins the running app checks its verifier against (self-test and background repair, verifier-health.js).
  const programPins = {}; for (const rel of Object.values(VERIFIER_TYPES)) { const src = path.join(root, 'desktop/verifier/bin', rel); if (fs.existsSync(src)) programPins[rel.split('/')[0]] = sha(src); }
  fs.writeFileSync(path.join(app, 'config.json'), JSON.stringify({ site, version: APP_VERSION, build: BUILD, verifier: { programs: programPins, paramsUrl: VERIFIER_PARAMS.PARAMS_URL, paramsSha: VERIFIER_PARAMS.PARAMS_SHA, paramsTree: VERIFIER_PARAMS.PARAMS_TREE }, kitPublicKey: fs.readFileSync(path.join(root, 'rig-companion', 'kit-public-key.pem'), 'utf8') }));
  fs.copyFileSync(path.join(root, 'deploy/brand/icon-512.png'), path.join(app, 'icon.png'));
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const asarFile = path.join(out, 'app.asar');
  await asar.createPackage(app, asarFile);
  const headerSha = crypto.createHash('sha256').update(asar.getRawHeader(asarFile).headerString).digest('hex');
  fs.copyFileSync(path.join(root, 'deploy/brand/icon-512.png'), path.join(out, 'icon.png'));
  execFileSync('python3', ['-c', `from PIL import Image; im=Image.open('${path.join(root, 'deploy/brand/icon-512.png')}').convert('RGBA'); im.save('${path.join(stage, 'icon.ico')}', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)]); im.resize((1024,1024)).save('${path.join(out, 'icon.icns')}')`]);
  const verifierVars = {}, verifierFiles = [];
  for (const [k, rel] of Object.entries(VERIFIER_TYPES)) {
    const src = path.join(root, 'desktop/verifier/bin', rel);
    if (!fs.existsSync(src)) { verifierVars[k] = ''; continue; }
    const dst = path.join(out, 'verifier', rel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst);
    if (fs.statSync(dst).size > 25 * 1024 * 1024) throw new Error('verifier over the 25 MiB Pages limit: ' + rel);
    verifierVars[k] = sha(dst); verifierFiles.push('verifier/' + rel);
  }
  const vars = { ...PINS, ...verifierVars, ...VERIFIER_PARAMS, ELECTRON_VERSION: ELECTRON, APP_VERSION, APP_BUILD: BUILD, SITE: site, APP_ASAR_SHA: sha(asarFile), ASAR_HEADER_SHA: headerSha, ICON_SHA: sha(path.join(out, 'icon.png')), ICNS_SHA: sha(path.join(out, 'icon.icns')) };
  const fill = t => t.replace(/__([A-Z0-9_]+)__/g, (m, k) => { if (!(k in vars)) throw new Error('unfilled ' + m); return vars[k]; });
  const inst = path.join(root, 'desktop/installers');
  fs.writeFileSync(path.join(out, 'install.sh'), fill(fs.readFileSync(path.join(inst, 'install.sh'), 'utf8')), { mode: 0o755 });
  // Linux one-click (.deb, owner 27 Nov: "buttons, not prompts"): double-click it, press Install in the software app.
  // It carries the checked app.asar; its postinst fetches the pinned Electron runtime (too big to host here) as root.
  { const deb = path.join(stage, 'deb'), dsrc = path.join(inst, 'deb'), shTxt = fs.readFileSync(path.join(inst, 'install.sh'), 'utf8');
    const fz = shTxt.slice(shTxt.indexOf('fuses() { perl'), shTxt.indexOf("Nothing was installed.'; }", shTxt.indexOf('fuses() { perl')) + "Nothing was installed.'; }".length);
    if (!fz.startsWith('fuses() {') || !fz.includes('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX')) throw new Error('fuse code not found in install.sh');
    const stamp = process.env.P1W_DEB_STAMP || new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
    const dv = { ...vars, DEB_VERSION: `${APP_VERSION}+${stamp}` }, fillD = t => t.replace(/__([A-Z0-9_]+)__/g, (m, k) => { if (!(k in dv)) throw new Error('unfilled ' + m); return dv[k]; });
    const lib = path.join(deb, 'usr/lib/parano1d-world-wallet'), ctl = path.join(deb, 'DEBIAN'), apps = path.join(deb, 'usr/share/applications'), bin = path.join(deb, 'usr/bin');
    for (const d of [lib, ctl, apps, bin]) fs.mkdirSync(d, { recursive: true, mode: 0o755 });
    fs.copyFileSync(asarFile, path.join(lib, 'app.asar')); fs.copyFileSync(path.join(root, 'deploy/brand/icon-512.png'), path.join(lib, 'icon.png'));
    fs.writeFileSync(path.join(lib, 'setup-runtime.sh'), fillD(fs.readFileSync(path.join(dsrc, 'setup-runtime.sh'), 'utf8').replace('__FUSES__', () => fz)), { mode: 0o755 });
    fs.copyFileSync(path.join(dsrc, 'parano1d-world-wallet.desktop'), path.join(apps, 'parano1d-world-wallet.desktop'));
    fs.symlinkSync('/opt/parano1d-world-wallet/parano1d-world-wallet', path.join(bin, 'parano1d-world-wallet'));
    fs.writeFileSync(path.join(ctl, 'control'), fillD(fs.readFileSync(path.join(dsrc, 'control'), 'utf8')));
    for (const f of ['postinst', 'prerm', 'postrm']) fs.writeFileSync(path.join(ctl, f), fs.readFileSync(path.join(dsrc, f), 'utf8'), { mode: 0o755 });
    for (const f of [path.join(lib, 'app.asar'), path.join(lib, 'icon.png'), path.join(apps, 'parano1d-world-wallet.desktop'), path.join(ctl, 'control')]) fs.chmodSync(f, 0o644);
    execFileSync('dpkg-deb', ['--root-owner-group', '-Zxz', '--build', deb, path.join(out, 'Parano1d-World-Wallet-Linux.deb')], { stdio: 'pipe' }); }
  const win = path.join(stage, 'Parano1d-World-Wallet-Windows'); fs.mkdirSync(win);
  fs.writeFileSync(path.join(win, 'Install.ps1'), fill(fs.readFileSync(path.join(inst, 'Install.ps1'), 'utf8')).replace(/\r?\n/g, '\r\n'));
  fs.writeFileSync(path.join(win, 'Uninstall.ps1'), fs.readFileSync(path.join(inst, 'Uninstall.ps1'), 'utf8').replace(/\r?\n/g, '\r\n'));
  fs.copyFileSync(path.join(inst, 'Install.cmd'), path.join(win, 'Install.cmd'));
  fs.copyFileSync(asarFile, path.join(win, 'app.asar')); fs.copyFileSync(path.join(stage, 'icon.ico'), path.join(win, 'icon.ico'));
  fs.writeFileSync(path.join(win, 'READ ME.txt'), `Parano1d World Desktop Wallet ${APP_VERSION}\r\n\r\n1. Extract this whole folder.\r\n2. Double-click Install.cmd.\r\n\r\nIt downloads the official Electron ${ELECTRON} runtime from GitHub, checks its SHA-256, adds the wallet app (checked too) and creates Start menu and Desktop shortcuts. To update, download and run the newest installer: your wallet data is kept. Uninstall from Settings > Apps.\r\n`);
  const zip = path.join(out, 'Parano1d-World-Wallet-Windows.zip');
  execFileSync('zip', ['-q', '-r', '-X', zip, 'Parano1d-World-Wallet-Windows'], { cwd: stage });
  // One-file Windows Setup (owner, 11 Dec): the same checked Install.ps1 inside a normal installer window (NSIS).
  // Published when makensis is installed on the build machine (apt-get install nsis); the zip stays as the fallback.
  const winSetup = [];
  try { execFileSync('makensis', ['-VERSION'], { stdio: 'pipe' });
    const vi = (APP_VERSION.match(/\d+/g) || []).concat(['0', '0', '0', '0']).slice(0, 4).join('.');
    execFileSync('makensis', ['-V2', `-DSRC=${win}`, `-DOUT=${path.join(out, 'Parano1d-World-Wallet-Setup.exe')}`, `-DVERSION=${APP_VERSION}`, `-DVIVERSION=${vi}`, path.join(inst, 'setup.nsi')], { stdio: 'pipe' });
    if (fs.statSync(path.join(out, 'Parano1d-World-Wallet-Setup.exe')).size > 1e6) winSetup.push('Parano1d-World-Wallet-Setup.exe');
  } catch (e) { console.warn('  Windows Setup.exe not built (' + String(e.message || e).split('\n')[0] + '); the .zip is offered.'); }
  // SHA256SUMS (the format sha256sum -c / shasum -a 256 -c read) and the checksums shown on the download page.
  // Signed + notarized Mac disk images (desktop/release/sign-mac.sh, run on the Mac) are published when present in
  // desktop/release/signed/: one per chip, renamed to fixed download names. Without them the page offers the Terminal install.
  const MAC_DMG = { 'mac-arm64': 'Parano1d-World-Wallet-Mac-AppleSilicon.dmg', 'mac-x64': 'Parano1d-World-Wallet-Mac-Intel.dmg' };
  const signedDir = path.join(root, 'desktop', 'release', 'signed'), macFiles = [];
  for (const [k, name] of Object.entries(MAC_DMG)) {
    const src = fs.existsSync(signedDir) ? fs.readdirSync(signedDir).find(f => f.endsWith(`-${k}.dmg`)) : null;
    if (src && fs.statSync(path.join(signedDir, src)).size > 1e6) { fs.copyFileSync(path.join(signedDir, src), path.join(out, name)); macFiles.push(name); }
  }
  const listed = [...winSetup, 'Parano1d-World-Wallet-Windows.zip', 'Parano1d-World-Wallet-Linux.deb', 'install.sh', 'app.asar', 'icon.png', 'icon.icns', ...macFiles, ...verifierFiles];
  fs.writeFileSync(path.join(out, 'SHA256SUMS'), listed.map(f => `${sha(path.join(out, f))}  ${f}`).join('\n') + '\n');
  { const page = path.join(path.dirname(path.dirname(out)), 'desktop-wallet.html');
    if (fs.existsSync(page)) { const t = fs.readFileSync(page, 'utf8').split('__SHA_INSTALL_SH__').join(sha(path.join(out, 'install.sh'))).split('__SHA_WIN_ZIP_UPPER__').join(sha(path.join(out, 'Parano1d-World-Wallet-Windows.zip')).toUpperCase()).split('__SHA_LINUX_DEB__').join(sha(path.join(out, 'Parano1d-World-Wallet-Linux.deb'))); fs.writeFileSync(page, t); } }
  fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version: APP_VERSION, build: BUILD, electron: ELECTRON, files: Object.fromEntries([...winSetup, 'app.asar', 'install.sh', 'Parano1d-World-Wallet-Windows.zip', 'Parano1d-World-Wallet-Linux.deb', 'icon.png', 'icon.icns', ...macFiles, 'SHA256SUMS'].map(f => [f, { sha256: sha(path.join(out, f)), bytes: fs.statSync(path.join(out, f)).size }])) }, null, 1));
  // Files over the site's 25 MiB per-file limit (the signed Mac dmgs) go up as 16 MiB pieces <name>.partN, and the site's
  // worker joins them back into one normal download at the same address (_worker.js, bigDownload). pieces.json holds the
  // size, piece count and SHA-256 of each whole file; SHA256SUMS above already lists the whole file's hash.
  const PIECE = 16 * 1024 * 1024, pieces = {};
  for (const f of fs.readdirSync(out)) { const full = path.join(out, f), size = fs.statSync(full).size; if (size <= 24 * 1024 * 1024) continue;
    if (!/^Parano1d-World-Wallet-Mac-(AppleSilicon|Intel)\.dmg$/.test(f)) throw new Error(`${f} is over the site's file limit and has no piece rule`);
    const buf = fs.readFileSync(full), n = Math.ceil(size / PIECE); for (let i = 0; i < n; i++) fs.writeFileSync(path.join(out, `${f}.part${i + 1}`), buf.subarray(i * PIECE, Math.min(size, (i + 1) * PIECE)));
    pieces[f] = { size, sha256: sha(full), pieces: n, pieceBytes: PIECE }; fs.rmSync(full); }
  fs.writeFileSync(path.join(out, 'pieces.json'), JSON.stringify(pieces, null, 1) + '\n');
  fs.rmSync(stage, { recursive: true, force: true });
  return vars;
}
if (import.meta.url === `file://${process.argv[1]}`) buildDesktop().then(v => console.log('desktop wallet built', v.APP_ASAR_SHA));
