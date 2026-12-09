'use strict';
// D4: compare the Desktop Wallet's app fingerprint on parano1dworld.com with the independent copy in the public GitHub
// repo. Pure logic; the two readers are passed in. States: match, differs (don't install), older (GitHub copy is for
// another build: not republished yet), unreachable.
const GITHUB_SUMS = 'https://raw.githubusercontent.com/Parano1d-World/parano1d-world-website/main/DOWNLOAD-SHA256SUMS.txt';
function sumsOf(text, prefix = '') { const m = new Map(); for (const l of String(text).split(/\r?\n/)) { const x = /^([0-9a-f]{64}) {2}(\S+)$/.exec(l.trim()); if (x) m.set(x[2].startsWith(prefix) ? x[2].slice(prefix.length) : x[2], x[1]); } return m; }
async function secondCopy(build, { site, github }) {
  try {
    const [a, b] = await Promise.all([site(), github()]);
    if (typeof a !== 'string' || typeof b !== 'string' || a.length > 64000 || b.length > 64000) return { state: 'unreachable' };
    const s = sumsOf(a).get('app.asar'), g = sumsOf(b, 'downloads/desktop/').get('app.asar'), ghBuild = (/^# Desktop Wallet build ([0-9a-f]{8,64})\.$/m.exec(b) || [])[1] || '';
    if (!s || !g) return { state: 'unreachable' };
    // The GitHub copy names the Desktop build it was made for; a copy for another build is not republished yet.
    if (!ghBuild || ghBuild !== build) return { state: 'older', build: ghBuild };
    return s === g ? { state: 'match', build } : { state: 'differs', build };
  } catch { return { state: 'unreachable' }; }
}
module.exports = { secondCopy, sumsOf, GITHUB_SUMS };
