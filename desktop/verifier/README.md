# Desktop on-device verifier (shipped 1 Dec 2026)

The Desktop Wallet runs the phones' native node program (`paramo1d`) for "Verify on this device"
(`desktop/main.js` → `p1w://wallet/local/verifier/*`). It is **on by default** whenever the installer added it, and
Settings → "Verify on this device" turns it off. Without it, the app keeps "Checked by our node" labels.

## Source (one pinned tree for every platform)
- Base: `Vendor/paramo1d` from the public iOS repository, App Store edition 1.0.0 (31), commit of 1 Dec 2026 05:40 CT
  (https://github.com/Parano1d-World/parano1d-world-wallet-ios).
- `paramo1d-desktop-1201.patch` (against that base, 4 files):
  - `src/main.rs`: the `api` command, with one JSON request on stdin and one JSON result on stdout. Allowed: `sync_once`, `transaction_status`,
    `receipt_check`, `peer_wallet_probe`, `payment_context`, `broadcast_send`. Anything that signs is refused.
  - `src/courier_api.rs`, `src/mobile_wallet.rs`: `payment_context` returns coins, empty slots, epoch anchor and fees from this
    computer's verified view, address only. Without a wallet identity (the desktop never passes its key), the view is
    read from peers each time instead of being sealed into a cache. That cache needs the key, and before this fix the
    operation failed on desktop with "Missing wallet identity".
  - `src/mobile.rs`: iOS 229/34's recovery after a chain reorganization. If the installed asset State left the accepted chain,
    it is dropped (with its catch-up marker) and reinstalled from a snapshot checked against the accepted proof.
    The iPhone build carries the same change.
- `paramo1d-api.patch` is the older (23–26 Nov) version, kept for history.
- Packaged as `paramo1d-desktop-src-1201.zip` (SHA-256 pinned in the build scripts).

## Builds (each live-tested against mainnet on its own platform)
| Type | Built on | Live test |
|---|---|---|
| `bin/linux-x64/paramo1d` | this workspace (Rust 1.97) | guard tests only; the installer self-test runs it on each computer |
| `bin/mac-x64/paramo1d` | Mac mini, Rust 1.96 (`Build-Verifier-Mac.command`) | 1 Dec: guard, fresh sync (block 359,374 in under a minute), peer balance, payment context |
| `bin/mac-arm64/paramo1d` | Mac mini (cross-built, ad-hoc signed) | guard checked by the installer self-test on Apple Silicon |
| `bin/win-x64/paramo1d.exe` | the rig (`Build-Verifier.ps1`) | guard, fresh sync, peer balance, payment context |

The Linux build needs glibc 2.38 or newer. On older systems the installer's self-test fails, so the wallet installs
without the verifier.

## Shipping
- `tools/build-desktop.mjs` publishes each program at `downloads/desktop/verifier/<type>/` with its SHA-256 written
  into the installers (`install.sh`, `Install.ps1`, the .deb's `setup-runtime.sh`), and lists it in `SHA256SUMS`.
- The mainnet parameters (94 MB) come from the official paramo1d release, pinned (`87389c69…`). After unpacking they
  are checked again file by file (`PARAMS_TREE`).
- On an update, an installed copy whose program and parameters still match the pins is reused, with no download.
- Self-test before keeping it: `{"op":"payment_authorize"}` must be refused. Any failure (download, checksum, a program that won't
  run) removes the verifier, and the wallet installs normally.
- Tests: `tests/desktop-verifier-install.test.mjs` runs the real installer step with the real program and parameters.
