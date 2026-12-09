// Largest answer the window may receive through the app's own process. The biggest real one is a 4 MiB artwork image
// (the site refuses larger); everything else is JSON far below that. Read as a stream, so an oversized answer is
// dropped as soon as it passes the limit instead of filling memory.
'use strict';
const MAX_RESPONSE = 8 * 1024 * 1024;
async function readCapped(r, max) {
  if (Number(r.headers.get('content-length') || 0) > max) { try { await r.body?.cancel(); } catch {} return null; }
  if (!r.body) return Buffer.alloc(0);
  const parts = []; let n = 0; const rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { await rd.cancel(); } catch {} return null; } parts.push(Buffer.from(value)); }
  return Buffer.concat(parts, n);
}
module.exports = { MAX_RESPONSE, readCapped };
