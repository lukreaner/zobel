#!/usr/bin/env bash
# The tests load the model. Building the entire app and its workers is unnecessary.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export PATH="$PWD/node_modules/.bin:$PATH"
svelte-kit sync
cargo build --config 'profile.wasm-dev.package."*".opt-level=0' --locked \
  -p sable-model-wasm --target wasm32-unknown-unknown --profile wasm-dev
wasm-bindgen --target web --debug --out-dir src/generated/wasm --out-name sable_model \
  "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/wasm-dev/sable_model_wasm.wasm"

vitest run --project node --project happy-dom --maxWorkers=2 \
  src/lib/zobel src/lib/timeline/timeline-window.test.ts \
  src/lib/features/room/room-navigation.test.ts src/lib/platform/android-back.test.ts \
  src/lib/features/sidebar/MobileNavDrawer.svelte.test.ts \
  src/lib/features/sidebar/UserQuickTools.svelte.test.ts \
  src/lib/ui/swipe-gesture.test.ts src/lib/ui/swipe-back.svelte.test.ts
ZOBEL_MOTION_TESTS=1 vitest run --project browser --maxWorkers=1 src/lib/zobel
