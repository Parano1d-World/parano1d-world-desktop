// Optional "tie this wallet to this computer" (off unless the person turns it on in Settings). One random 32-byte
// secret, kept on disk only as ciphertext made by the operating system's keystore (macOS Keychain, Windows DPAPI,
// Linux libsecret/kwallet) through Electron safeStorage. The wallet window mixes it into its vault key, so a copied
// vault file can't be opened on another computer. This file never deletes or replaces an existing secret: losing it
// would make a tied wallet openable only from its master key.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

function createKeystore({ safeStorage, file, platform = process.platform, random = n => crypto.randomBytes(n) }) {
  /** A real keystore only: Linux without one falls back to a fixed key ("basic_text"), which protects nothing. */
  const available = () => { try { if (!safeStorage.isEncryptionAvailable()) return false;
    if (platform === 'linux') { const b = safeStorage.getSelectedStorageBackend?.(); if (!b || b === 'basic_text' || b === 'unknown') return false; } return true; } catch { return false; } };
  const exists = () => { try { return fs.statSync(file).isFile(); } catch { return false; } };
  /** The secret, or null. With create, makes one only when none exists yet. */
  function secret({ create = false } = {}) {
    if (!available()) return null;
    if (exists()) { try { const raw = Buffer.from(safeStorage.decryptString(fs.readFileSync(file)), 'base64'); return raw.length === 32 ? raw : null; } catch { return null; } }
    if (!create) return null;
    try { const raw = random(32), tmp = file + '.new'; fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, safeStorage.encryptString(raw.toString('base64')), { mode: 0o600, flag: 'wx' }); fs.renameSync(tmp, file);
      const back = Buffer.from(safeStorage.decryptString(fs.readFileSync(file)), 'base64'); return back.equals(raw) ? raw : null; // only a secret that reads back is ever used
    } catch { try { fs.rmSync(file + '.new', { force: true }); } catch {} return null; }
  }
  return { available, exists, secret };
}
module.exports = { createKeystore };
