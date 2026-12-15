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
  src/lib/settings/sync-selection.test.ts src/lib/settings/account-sync.svelte.test.ts \
  src/lib/zobel src/lib/timeline/timeline-window.test.ts \
  src/lib/features/room/room-navigation.test.ts src/lib/platform/android-back.test.ts \
  src/lib/features/room/conversation/ThreadView.svelte.test.ts \
  src/lib/features/room/timeline/TimelineMessage.svelte.test.ts \
  src/lib/features/sidebar/RoomNav.svelte.test.ts src/lib/features/sidebar/thread-sidebar.svelte.test.ts \
  electron/src/zobel-desktop-entry.test.ts electron/src/zobel-linux-icons.test.ts \
  src/lib/platform/app-icon.test.ts src/lib/features/settings/AppIconSettings.svelte.test.ts \
  src/lib/features/composer/RoomComposer.svelte.test.ts src/lib/features/composer/VoiceRecorder.svelte.test.ts \
  src/lib/config/config-reference.test.ts \
  src/lib/features/sidebar/MobileNavDrawer.svelte.test.ts \
  src/lib/features/sidebar/UserQuickTools.svelte.test.ts \
  src/lib/ui/swipe-gesture.test.ts src/lib/ui/swipe-back.svelte.test.ts
ZOBEL_MOTION_TESTS=1 vitest run --project browser --project browser-touch --maxWorkers=1 \
  src/lib/zobel src/lib/features/sidebar/AppShell.browser.test.ts \
  src/lib/features/room/timeline/TimelineItem.browser.test.ts \
  src/lib/features/settings/SettingsCategorySections.browser.test.ts
