#!/bin/bash
# Zobel: stands in for cargo while the release workflow builds the desktop app for another
# architecture than the runner's (macOS: Apple silicon on an Intel Mac). Sable's
# electron/build.mjs runs `cargo build` for the machine it runs on and takes the native core
# from target/release; this builds for $CROSS instead and copies the libraries there.
# Needs REAL_CARGO (the cargo it stands in for) and CROSS (a Rust target such as
# aarch64-apple-darwin). Everything but `cargo build` goes to cargo unchanged.
set -euo pipefail
if [ "${1:-}" != build ]; then exec "$REAL_CARGO" "$@"; fi
"$REAL_CARGO" "$@" --target "$CROSS"
out="${CARGO_TARGET_DIR:-target}"
mkdir -p "$out/release"
cp "$out/$CROSS"/release/*.dylib "$out/release/"
