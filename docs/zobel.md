# How Zobel stays close to Sable

Zobel is a fork of [Sable](https://git.sable.moe/SableClient/sable-next). Sable changes many
times a day, and Zobel merges those changes daily. This only works while Zobel's own changes
are small and sit where Sable rarely edits. This page lists what Zobel changes and how to
keep it that way.

## Merging Sable's changes

[`scripts/zobel/sync-upstream.sh`](../scripts/zobel/sync-upstream.sh) fetches Sable's `main`
branch from its GitHub mirror and merges it into the branch you have checked out. The
[`Sync with Sable`](../.github/workflows/zobel-sync-upstream.yml) workflow runs it once a day
on `main`. [Motion and navigation checks](../.github/workflows/zobel-quality.yml) run on the
merged code with read-only access. A fresh checkout repeats the merge with the same Sable
commit and only pushes if the base and the tested Git tree still match. If a check fails,
the sync opens or updates the existing attention issue and leaves `main` alone.

The same checks run on pull requests and pushes to `main` and `codex/**`. With the pinned
toolchain and JavaScript dependencies installed, run them locally with

```sh
pnpm exec playwright install --with-deps chromium --only-shell
scripts/zobel/check-motion.sh
```

The script builds the WASM model and runs the Zobel, timeline, drawer and navigation tests.
The list test counts layout reads during scrolling and reordering. Chromium checks the
messages at both ends, interrupted navigation and rapid tab changes. For frame times and
the system gesture itself, use “Measure motion” on an Android phone.

If the merge has conflicts, the script aborts it and lists the files. The workflow then opens
an issue titled "Sync with Sable needs attention". To finish the merge by hand:

```sh
git fetch https://github.com/SableClient/sable-next.git main
git merge FETCH_HEAD
# resolve the conflicts, keeping Zobel's change where the two disagree, then:
git commit
scripts/zobel/check-motion.sh
git push
```

The Zobel suite also fails when Sable has added interface text that
says "Sable" and nobody has decided yet whether it names the app or the Sable project.

`docs/settings.md` and the two schemas in `static` are generated from the settings, Zobel's
included. If `src/lib/config/config-reference.test.ts` fails after a merge, write them again
with `pnpm exec vitest run -u src/lib/config/config-reference.test.ts`.

## Files Zobel owns

The sync script keeps Zobel's version of these and drops Sable's changes to them:

- `README.md` and `CONTRIBUTING.md`
- `.github/ISSUE_TEMPLATE`, `.github/PULL_REQUEST_TEMPLATE.md` and `.github/SECURITY.md`
- `.github/workflows`. Sable's GitHub workflows build and publish Sable's releases, so Zobel
  removed them.

Everything under a `zobel` directory (`zobel`, `src/lib/zobel`, `src/lib/features/zobel`, `scripts/zobel`), the route `src/routes/(app)/bots`, the
end-to-end tests named `tests/e2e/zobel-*`, the core's `crates/sable-core/src/view/zobel_faces.rs` and `zobel_read.rs`, `crates/sable-core/src/zobel_forward.rs`,
the plugin `plugins/tauri-plugin-zobel-ai`, `electron/src/zobel-desktop-entry.ts` with its test, the capability `src-tauri/capabilities/zobel-ai.json`
and this page exist only in Zobel, so they never conflict.

## Keeping the README's list current

The README's section "How Zobel differs from Sable" lists every difference people would
notice. Whenever a change adds, removes or alters such a difference, update that list in the
same commit, along with the change file in `zobel/changes`. A new feature people use (not a
fix) also goes into `src/lib/zobel/features.ts`, which the app shows under Settings → "New in
Zobel", with `since` set to the release it will come with (the next version; `features.test.ts`
checks that an older one is in `zobel/CHANGELOG.md`).

## Edits to Sable's files

These are the places where Zobel changes a file that Sable also maintains. Each is a few
lines, and a conflict there is resolved by keeping Zobel's line.

| File                                                                                   | Change                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/deployment/default-app-name.ts`                                               | The app is called Zobel                                                                                                                                                                    |
| `src/lib/deployment/links.ts`                                                          | Source link and update feed point to Zobel; no community rooms                                                                                                                             |
| `src/lib/deployment/links.ts` (`bugReportUrl`)                                         | "Report a problem" leads to Zobel's GitHub issues, as there is no support room                                                                                                             |
| `electron/src/updater.ts`                                                              | The desktop app updates from Zobel's latest GitHub release, one feed for both channels (`scripts/zobel/desktop-build.mjs`)                                                                 |
| `src/lib/features/feedback/report-problem.svelte.ts`                                   | A report to a support room names the app by `appName()`, not as Sable                                                                                                                      |
| `src/lib/ui/SableBrandMark.svelte`                                                     | Shows the picture chosen as one's own logo, else Zobel's Wink icon, cut round, unless a deployment sets its own                                                                            |
| `src/lib/platform/updates.ts` (and its test)                                           | `supportsDesktopUpdateChecks()` also on a Mac, which cannot update itself (`src/lib/zobel/mac-update.ts`)                                                                                  |
| `src/lib/features/sidebar/DesktopUpdateAlert.svelte`, `AboutSettings.svelte`           | On a Mac the note of a new release offers its disk image instead of the package manager                                                                                                    |
| `electron/src/preload.ts`, `src/lib/platform/electron.ts`                              | `sableElectron.zobelArch`, so a Mac is offered its own disk image                                                                                                                          |
| `src/lib/settings/registry/panels.ts`, `src/lib/features/settings/category-panels.ts`  | Add the panel `zobel-custom-logo` (`src/lib/zobel/CustomLogoSettings.svelte`) to Appearance → Themes                                                                                       |
| `src/lib/settings/registry/developer.ts`, `src/lib/settings/registry/panels.ts`        | Add the section and panel "Measure motion" to Developer, not behind the developer tools                                                                                                    |
| `src/lib/features/settings/category-panels.ts`                                         | Maps that panel to `src/lib/zobel/motion-recorder/MotionRecorder.svelte`                                                                                                                   |
| `electron/src/main.ts`                                                                 | For the AppImage, calls `giveAppImageItsIcon` (`electron/src/zobel-desktop-entry.ts`) beside Sable's own scheme handler                                                                    |
| `electron/src/main.ts`                                                                 | The window is not `transparent` on a Mac, where that hides the title bar and the window buttons                                                                                            |
| `src/lib/features/settings/AboutSettings.svelte`                                       | "Powered by Sable." is always shown                                                                                                                                                        |
| `src/lib/i18n.ts`                                                                      | Passes each language through `src/lib/zobel/locale.ts`                                                                                                                                     |
| `src/app.html`, `static/manifest.webmanifest`                                          | Name of the installed web app                                                                                                                                                              |
| `src/lib/settings/definitions.ts`                                                      | Adds the setting `manualReadReceipts`                                                                                                                                                      |
| `src/lib/settings/registry/privacy.ts`                                                 | Lists that setting under Privacy                                                                                                                                                           |
| `src/lib/features/room/timeline/TimelineList.svelte`                                   | Hands read receipts to the "Seen" button when it is on, also while the window has no focus (`src/lib/zobel/HoldVisibleReceipt.svelte`)                                                     |
| `src/lib/features/forum/ForumPage.svelte`                                              | The same for forum rooms                                                                                                                                                                   |
| `src/lib/features/room/settings/RoomGeneralSettings.svelte`                            | Shows the per-chat choice for "Seen"                                                                                                                                                       |
| `src/routes/(app)/+layout.svelte`                                                      | Syncs the per-chat choices, marks the page with the look and listens for keyboard images                                                                                                   |
| `src/routes/(app)/+layout.svelte`                                                      | Opens a notification's chat in the list on the screen (`src/lib/zobel/notified-room.ts`)                                                                                                   |
| `src/lib/ui/breakpoints.ts`, `src/lib/ui/media.css`, `src/lib/ui/app-layout.svelte.ts` | Touch screens from 37rem wide get the split view (foldables in portrait), also while the keyboard is open                                                                                  |
| `src/lib/ui/breakpoints.test.ts`                                                       | Expects that breakpoint in the CSS                                                                                                                                                         |
| `src/lib/settings/definitions.ts`                                                      | Also adds the settings `chatLook` and `focusComposerOnOpen`                                                                                                                                |
| `src/lib/features/sidebar/RoomNav.svelte`, `src/lib/settings/registry/sidebar.ts`      | Limit the thread preview per room with `sidebarThreadLimit` and expand it in place. `SettingsCategorySections.svelte` supports counts alongside percentages.                               |
| `src/lib/features/room/timeline/TimelineMessage.svelte`                                | Keep grouped timestamps above bubbles and wrap the sender and action in one bubble for emotes, including call notices.                                                                     |
| `src/lib/zobel/liquid-glass.css`, `src/lib/zobel/motion.css`                           | Let the room list scroll under its header, tint settings groups and isolate the mobile thread from the covered chat.                                                                       |
| `src/lib/settings/registry/appearance.ts`                                              | Lists `chatLook` under Appearance, in a section of its own                                                                                                                                 |
| `src/lib/settings/registry/composer.ts`                                                | Lists `focusComposerOnOpen` under Composer                                                                                                                                                 |
| `src/lib/features/room/room-navigation.ts`                                             | Asks `focusComposerOnOpen()` before focusing the message field of a chat opened from the list                                                                                              |
| `src/lib/features/sidebar/SidebarNav.svelte`                                           | Leaves out the bar of spaces in the messenger look unless "Bar at the left" is chosen (`spaceBarShown()`), adds the floating list menu                                                     |
| `src/lib/features/sidebar/RoomNavHeader.svelte`                                        | Shows the list menu in the messenger look when it sits at the top (`listMenuAtTop()`)                                                                                                      |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Shows the time of the last message in the messenger look                                                                                                                                   |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | On touch screens in the split view a chat opened from the list replaces the open one in the history (`src/lib/zobel/room-history.svelte.ts`, test: `tests/e2e/zobel-back-to-list.spec.ts`) |
| `docs/settings.md`, `static/*.schema.json`                                             | Generated: they list Zobel's settings                                                                                                                                                      |
| `vendor/wry/src/android/kotlin/RustWebView.kt`                                         | Hands the keyboard's input connection to `ZobelKeyboardImages` (also listed in `vendor/wry/UPSTREAM.md`)                                                                                   |
| `src-tauri/gen/android/app/src/main/java/moe/sable/client/ZobelKeyboardImages.kt`      | Zobel's own file: tells keyboards the app takes GIFs and images and passes them to the page                                                                                                |
| `plugins/tauri-plugin-sable-push/android/src/main/java/moe/sable/push/PushNotifier.kt` | A notification for a chat named after its sender is shown as a direct chat (test in `PushNotifierTest.kt`)                                                                                 |
| `src/lib/features/settings/AppIconSettings.svelte`                                     | Adds Zobel's icons to the app icon picker: previews, names and order from `src/lib/zobel/app-icons.ts`                                                                                     |
| `src-tauri/gen/android/app/src/main/AndroidManifest.xml`                               | One launcher alias per Zobel icon, before Sable's (written by `scripts/zobel/app-icons.mjs`)                                                                                               |
| `src-tauri/gen/android/app/src/main/AndroidManifest.xml`                               | Declares `windowSoftInputMode="adjustResize"`, so Android does not pan the window for the keyboard                                                                                         |
| `src/lib/deployment/deployment.ts`                                                     | Lays Zobel's defaults (`src/lib/zobel/defaults.ts`) under the deployment's                                                                                                                 |
| `src/routes/(app)/to/[...permalink]/+page.svelte`                                      | Opens a notification's chat in the list read last (`src/lib/zobel/notified-room.ts`)                                                                                                       |
| `tests/e2e/fixtures/test.ts`                                                           | Serves Sable's look as the deployment's default unless a test sets `zobelDefaults`                                                                                                         |
| `src/lib/features/search/SearchView.svelte`                                            | Calls `focusSearchWhenOpened` (`src/lib/zobel/search-focus.ts`) and shows `src/lib/zobel/ChatMatches.svelte` above the messages it finds                                                   |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/sidebar.ts`              | Add the setting `chatListStatus` and list it under Sidebar, after message previews                                                                                                         |
| `src/lib/features/sidebar/RoomRowText.svelte`                                          | Puts `src/lib/zobel/RowMessageStatus.svelte` in front of the message preview                                                                                                               |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/appearance.ts`           | Add the settings `zobelMotion` and `messagePhysics` and list them under Appearance, after the look                                                                                         |
| `src/lib/features/room/room-navigation.ts`                                             | A chat opened from the list on a phone waits for `chatDrawn()` (`src/lib/zobel/chat-drawn.ts`) before it slides in                                                                         |
| `src/lib/features/room/timeline/TimelineList.svelte`                                   | Takes what it shows while loading from `src/lib/zobel/TimelinePlaceholder.svelte` and attaches `timelineMotion` (`src/lib/zobel/list-motion.ts`)                                           |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Attaches `reorderSmoothly` (`src/lib/zobel/list-motion.ts`) to the list of rooms                                                                                                           |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Attaches `edgeStretch` (`src/lib/zobel/edge-stretch.ts`) to the element that scrolls the list                                                                                              |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Attaches `bannerAway` (`src/lib/zobel/banner-away.ts`) to the element that scrolls the list                                                                                                |
| `src-tauri/gen/android/app/src/main/res/values*/themes.xml`                            | No `windowSplashScreenAnimatedIcon`, so the start screen shows the icon of the launcher entry that was tapped (the chosen app icon)                                                        |
| `src/lib/features/room/timeline/timeline-row.svelte.ts`                                | Long press and context menu leave a field being typed in alone (`inTextField()`, `src/lib/zobel/text-field-press.ts`)                                                                      |
| `postcss.config.js`                                                                    | Runs `scripts/zobel/postcss-hover.mjs` over all styles                                                                                                                                     |
| `src/lib/features/settings/sections.ts`                                                | Adds the page AI (`src/lib/zobel/ai/AiSettings.svelte`) to the settings, before Developer                                                                                                  |
| `src/lib/features/settings/sections.ts`                                                | Adds the page "New in Zobel" (`src/lib/zobel/ZobelFeatures.svelte`) first in the settings, in a group of its own                                                                           |
| `src/routes/(app)/+layout.svelte`                                                      | Mounts the welcome (`src/lib/zobel/welcome/ZobelWelcome.svelte`), which opens itself once per device                                                                                       |
| `src/routes/(app)/+layout.svelte`                                                      | Notes once per start when the Intel app runs on Apple silicon (`src/lib/zobel/rosetta.ts`)                                                                                                 |
| `electron/src/main.ts`, `electron/src/preload.ts`                                      | Pass `app.runningUnderARM64Translation` to the page as `--zobel-rosetta` and `sableElectron.zobelRosetta`                                                                                  |
| `src/lib/platform/electron.ts`                                                         | `ElectronBridge` has `zobelRosetta`                                                                                                                                                        |
| `src/lib/features/emotes/steal-emotes.ts`                                              | `emoteCandidates` parses a message's HTML once (`src/lib/zobel/emote-candidates-cache.ts`)                                                                                                 |
| `tests/e2e/fixtures/test.ts`                                                           | Marks each test's browser as welcomed already unless a test sets `zobelWelcome`                                                                                                            |
| `src/lib/features/room/messages/MessageBody.svelte`                                    | Puts `src/lib/zobel/ai/VoiceTranscript.svelte` under a voice message                                                                                                                       |
| `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `Cargo.lock`                           | Depend on `plugins/tauri-plugin-zobel-ai` and register it (one line each)                                                                                                                  |
| `src/lib/features/sidebar/UserQuickTools.svelte`                                       | The chats tab of the phone's bottom bar is the current one on every list of chats, also Home and "Rooms outside spaces"                                                                    |
| `src/lib/features/settings/AboutSettings.svelte`                                       | Also shows `src/lib/zobel/Changelog.svelte` below the options                                                                                                                              |
| `src/lib/features/room/timeline/TimelineList.svelte`                                   | Spells out the actions of the note of new messages by the width of the chat instead of the window (a container query in its styles)                                                        |
| `src/lib/ui/long-press.svelte.ts`                                                      | `LongPress.start` asks `pressCaughtAScroll()` (`src/lib/zobel/scroll-stop.ts`) and ignores a finger that stopped a gliding list                                                            |
| `crates/sable-core/src/view/mod.rs`, `crates/sable-core/src/view/room.rs`              | Declare `zobel_faces.rs` and, in `room_info`, ask it for the people of a chat without a picture that is no direct chat                                                                     |
| `crates/sable-core/src/view/mod.rs`, `crates/sable-core/src/view/room.rs`              | Declare `zobel_read.rs`; `room_info` asks it into `RoomInfo.zobel_read`, `room_list_item` hands that to the latest event; the `LatestEventView`s name it                                   |
| `crates/sable-core/src/protocol.rs`                                                    | `LatestEventView.zobel_read`, sent only when true; `specta(skip)` keeps it out of `protocol.ts`, so Sable's test data stays valid                                                          |
| `crates/sable-core/src/subscriptions.rs`                                               | `watch_row_account_data` also starts `zobel_read::watch_receipts`, which sends it rooms where someone else's receipt came in                                                               |
| `crates/sable-core/src/room_list_rows.rs`                                              | The two `RoomInfo`s of its tests name `zobel_read`                                                                                                                                         |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Asks `src/lib/zobel/chat-faces.ts` whose faces a row without a picture shows, and draws a single one with `src/lib/zobel/ChatFace.svelte`                                                  |
| `src/lib/features/room/RoomView.svelte`                                                | The header of a chat without a picture shows its one other person (`soleFace()`)                                                                                                           |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/timeline.ts`             | Add the setting `hideBridgeMessages` and list it under Timeline, with the other hidden room events                                                                                         |
| `src/lib/features/room/timeline/timeline-format.ts`                                    | `isVisibleEvent` asks `fromBridgeBot()` (`src/lib/zobel/bridge-bots.svelte.ts`)                                                                                                            |
| `src/routes/(app)/+page.svelte`                                                        | Asks `startsInLastChat()` (`src/lib/zobel/start-page.ts`) before it restores the last chat, and otherwise starts in `lastListPath()` (setting `reopenLastList`)                            |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/sidebar.ts`              | Add the setting `reopenLastList` and list it under Sidebar, after "Restore last viewed room"                                                                                               |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/accessibility.ts`        | Add the setting `bridgeBadgeSize` and list it under Accessibility → Display (size: `src/lib/zobel/sable-fixes.css`)                                                                        |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Puts `src/lib/zobel/ListSettingsButton.svelte` (a gear to the settings, phone only) next to the sort button                                                                                |
| `src/lib/features/room/RoomView.svelte`, `src/lib/features/forum/ForumPage.svelte`     | Tell the messages which chat they are in (`provideLinkPreviewRoom`, `src/lib/zobel/room-link-previews.svelte.ts`)                                                                          |
| `src/lib/features/room/media/embeds/LinkEmbed.svelte`                                  | Leaves out link previews in a chat that has them switched off (`useLinkPreviewsShown`)                                                                                                     |
| `src/lib/features/room/settings/RoomGeneralSettings.svelte`                            | Puts `src/lib/zobel/RoomLinkPreviewSetting.svelte` under the read receipt row                                                                                                              |
| `src/routes/(app)/+layout.svelte`                                                      | Syncs the chats with link previews off (`roomLinkPreviewsDocument`)                                                                                                                        |
| `src/lib/features/room/discovery/FindOrJoinDialog.svelte`                              | Asks in "New chat" whether a new conversation is encrypted (`src/lib/zobel/DirectEncryptionChoice.svelte`) and passes a choice made to `openDirectMessage`                                 |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/timeline.ts`             | Add the setting `typingBelowSeen` and list it under Timeline, after hiding typing indicators                                                                                               |
| `src/lib/features/room/timeline/TimelineList.svelte`                                   | Hands the typing indicator to `SeenBar.svelte` while the "Seen" button is shown and `typingBelowSeen` is on                                                                                |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/privacy.ts`              | Add the setting `keepDeletedMessages` and list it under Privacy, after marking chats as read by hand                                                                                       |
| `src/lib/features/room/timeline/TimelineList.svelte`                                   | Hands the messages it shows to `rememberMessages` (`src/lib/zobel/kept-messages.svelte.ts`)                                                                                                |
| `src/lib/features/room/messages/message-action-controller.svelte.ts`                   | Offers "View content" on a deleted message this device kept a copy of, and shows that copy before asking the server                                                                        |
| `src/lib/features/room/room-navigation.ts`                                             | The back arrow on a phone lets the list slide in first (`leaveChatSliding`, `src/lib/zobel/drawer-motion.ts`) and goes back once it has arrived                                            |
| `src/lib/settings/registry/panels.ts`, `src/lib/features/settings/category-panels.ts`  | List Zobel's design editor (`src/lib/zobel/designer/`) first under Appearance → Themes                                                                                                     |
| `src/lib/features/sidebar/MobileNavDrawer.svelte`                                      | A swipe starts where a finger stopped Zobel's slide to the list (`heldOffset`, `src/lib/zobel/drawer-motion.ts`)                                                                           |
| `src/lib/config/config-reference.test.ts`                                              | Reads the names of Zobel's settings for those generated files                                                                                                                              |
| Tests next to these files                                                              | Expect "Zobel" where they expected "Sable"                                                                                                                                                 |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/appearance.ts`           | Add the setting `glassLook` and list it under Appearance → Look (`src/lib/zobel/glass-look.css`)                                                                                           |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/composer.ts`             | Add the setting `cleanBridgedForwards` and list it under Composer → Sending                                                                                                                |
| `src/lib/features/room/messages/message-selection.svelte.ts`                           | `forwardToRooms` adds `bridgedForwardParams()` (`src/lib/zobel/bridged-forwards.ts`) to each forward                                                                                       |
| `crates/sable-core/src/api/messages.rs`                                                | `ForwardParams.zobel_plain` (`specta(skip)`, so `protocol.ts` stays Sable's); when set, the handler calls `zobel_forward_message`                                                          |
| `crates/sable-core/src/messages.rs`                                                    | `forward_message` hands on to `zobel_forward_message`, which drops the header (`zobel_forward.rs`) when asked; declares that module                                                        |
| `src/lib/features/room/conversation/ThreadView.svelte`                                 | Tells its messages which thread they are in (`provideLinkPreviewThread`) and puts `src/lib/zobel/ThreadLinkPreviewButton.svelte` in its header                                             |
| `src/lib/ui/VoiceMessagePlayer.svelte`                                                 | Plays through `zobelVoice` (`src/lib/zobel/voice-dock/voice-player.svelte.ts`), one player for the whole app, in place of `nativeAudio`; the volume stays where Sable shows it             |
| `src/lib/features/sidebar/SidebarNav.svelte`, `src/routes/(app)/+layout.svelte`        | Show the voice message that plays on (`src/lib/zobel/voice-dock/VoiceDock.svelte`): a bar under the call bar, a card over another chat on a phone                                          |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/media.ts`                | Add the setting `voiceKeepsPlaying` and list it under Media → Playback                                                                                                                     |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/appearance.ts`           | Add the settings `bubbleTails` and `voiceBubble` and list them under Appearance → Look (`src/lib/zobel/messenger-look.css`)                                                                |
| `src/routes/(app)/design/+page.svelte`                                                 | Zobel's own route: the design editor as a page (`src/lib/zobel/designer/DesignEditorPage.svelte`)                                                                                          |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Sorts its chats with `sortIntoInbox` and draws archived ones and those of low priority under the list (`src/lib/zobel/ChatInboxSections.svelte`)                                           |
| `src/lib/features/sidebar/RoomOptionsMenu.svelte`                                      | Adds "Archive" and "Low priority" after "Favourite" (`src/lib/zobel/ChatInboxMenuItems.svelte`)                                                                                            |
| `src/routes/(app)/+layout.svelte`                                                      | Syncs the archive and low priority (`chatInboxDocument`)                                                                                                                                   |
| `src/lib/features/room/settings/RoomGeneralSettings.svelte`                            | A space's settings get the rows for read receipts by hand and link previews, for all its chats (`space`)                                                                                   |
| `.github/workflows/zobel-release.yml`                                                  | Before the web app and Android are built, `scripts/zobel/check-update-notes.mjs` checks that the app's changelog starts with this release                                                  |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/timeline.ts`             | Add the setting `hideBridgeReceipts` and list it under Timeline → read receipts                                                                                                            |
| `src/lib/features/room/timeline/timeline-format.ts`                                    | `visibleTimelineItems` takes the read receipts of bridge bots off each item first (`withoutBridgeReaders`)                                                                                 |
| `src/lib/features/room/RoomView.svelte`                                                | Readers at the foot of the chat leave out bridge bots too (`bridgeBotReader`)                                                                                                              |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/appearance.ts`           | Add the setting `fileCaptionBubble` and list it under Appearance → Look, after `fileBubble`                                                                                                |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/sidebar.ts`              | Add the setting `quietLowPriority` and list it under Sidebar → unread badges                                                                                                               |
| `src/lib/features/sidebar/SidebarNav.svelte`                                           | Leaves chats of low priority out of what the bar of spaces shows unread (`sidebarUnread`, `sidebarBadge`, `quietInSidebar`)                                                                |
| `src/lib/features/sidebar/SidebarNav.svelte`                                           | Shows a bridged Discord server as a space of its own though it is inside another one (`standingServers()`, `src/lib/zobel/discord-spaces.ts`)                                              |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/sidebar.ts`              | Add the setting `discordServersAsSpaces` and list it under Sidebar, after "Subspace hierarchy limit"                                                                                       |
| `src/lib/features/room/messages/MessageBody.svelte`                                    | Tells `VoiceTranscript` whether a voice message is the reader's own, for "Transcribe automatically"                                                                                        |
| `src/lib/features/settings/sections.ts`                                                | Adds the page "Bots" (`src/lib/features/zobel/bots/BotManager.svelte`) after AI                                                                                                            |
| `src/lib/features/sidebar/UserQuickTools.svelte`                                       | The phone's bottom bar takes its pages from `bottomBarTools()` (`src/lib/zobel/bottom-bar.ts`)                                                                                             |
| `src/lib/ui/Tabs.svelte`                                                               | Cancels a pending tab change when another tap or swipe takes over and finishes immediately with reduced motion                                                                             |
| `vitest.config.ts`                                                                     | Limits the dependency scan for `scripts/zobel/check-motion.sh` to the tests that use only the WASM model                                                                                   |
| `src/lib/features/room/room-navigation.ts`, `src/lib/ui/tab-transition.ts`             | `/bookmarks` and `/bots` are pages of the bottom bar like the inbox                                                                                                                        |
| `src/lib/settings/definitions.ts`, `src/lib/settings/registry/panels.ts`               | Add the setting `bottomBarTabs` and its panel `zobel-bottom-bar` under Sidebar                                                                                                             |
| `src/lib/features/settings/category-panels.ts`                                         | Maps that panel to `src/lib/zobel/BottomBarSettings.svelte`                                                                                                                                |
| `src/lib/features/room/timeline/TimelineList.svelte`                                   | Under the "Seen" button, the note of what a bridge's bot wrote and the chat hides (`src/lib/features/zobel/HiddenBridgeNotes.svelte`)                                                      |
| `src/lib/features/room/timeline/TimelineMessage.svelte`                                | Lets the times in a message be tapped (`tap-dates.ts`) and shows its translation (`MessageTranslation.svelte`)                                                                             |
| `src/lib/features/room/timeline/timeline-rows.svelte.ts`, `TimelineList.svelte`        | Put the messages of a person's joined chats among the open chat's (`src/lib/zobel/people/merge.ts`)                                                                                        |
| `src/lib/features/room/RoomView.svelte`                                                | Sets up the joined chats (`person-chat.svelte.ts`) and the choice of network above the message field                                                                                       |
| `message-menu-items.ts`, `message-action-controller.svelte.ts`                         | Add "Remind me" and "Translate" to a message's menu                                                                                                                                        |
| `src/lib/features/sidebar/RoomNav.svelte`                                              | Due and coming reminders around the list, joined chats as one row; `preview-text.ts` split out for the widget                                                                              |
| `src/lib/features/search/SearchView.svelte`                                            | Shows the voice messages found by their transcript (`src/lib/features/zobel/search`)                                                                                                       |
| `src/lib/features/calendar/CalendarEventDialog.svelte`                                 | Uses message `prefill` or the selected day, counts whole days across clock changes and hides repetition for one occurrence                                                                 |
| `src/lib/features/calendar/CalendarPage.svelte`                                        | Follows the saved date and asks which occurrences to change (`src/lib/zobel/SeriesDialog.svelte` and `calendar.ts`)                                                                        |
| `src/lib/ui/primitives/DateTimeField.svelte`                                           | Gives the date and time segments accessible names in the app language                                                                                                                      |
| `src/lib/calendar/calendar-events.ts`                                                  | Skips excluded occurrences, counts all-day dates in local days and exposes the wall time in the event’s zone                                                                               |
| `src/lib/features/composer/VoiceRecorder.svelte` (and its test)                        | Uses the composer’s send button for voice messages and a stop button for dictation                                                                                                         |
| `src/lib/features/room/messages/DeleteMessageDialog.svelte`                            | Warns about readable copies according to `keepDeletedMessages`                                                                                                                             |
| `vitest.config.ts`                                                                     | Runs `src/lib/zobel/float-menu.browser.test.ts` with touch enabled                                                                                                                         |
| `src/lib/settings/registry/timeline.ts`, `sidebar.ts`                                  | List `tapDates`, `widgetChats` and `widgetPreviews`                                                                                                                                        |
| `src/routes/(app)/+layout.svelte`                                                      | Runs reminders and the widget, and syncs reminders, translations and joined chats                                                                                                          |
| `crates/sable-core/src/sealed_account_data.rs`                                         | Never writes those three to the account unsealed                                                                                                                                           |
| `plugins/tauri-plugin-sable-push/…/PushNotifier.kt`                                    | Tells the widget what a push brought (`ZobelWidgetNews.kt`)                                                                                                                                |
| `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`                                         | Add `plugins/tauri-plugin-zobel-home`                                                                                                                                                      |

## Interface text

Sable writes most interface text with `{{appName}}`, which becomes "Zobel" automatically. A
few strings spell "Sable" out. Zobel does not edit the files in `src/locales`, because Sable
updates them constantly. Instead `src/lib/zobel/app-name-in-locale.ts` holds two lists:

- `APP_NAME_KEYS`: strings that mean the app you are running. "Sable" is replaced by the app
  name when a language loads.
- `UPSTREAM_NAME_KEYS`: strings about the Sable project, its services, its donors or its
  themes. These keep saying Sable, because that is still true.

Sable's own text that its German translation lacks shows in English. Where that stands out,
including the first screen and the calendar, `src/lib/zobel/locales/de-gaps.json` fills in
missing text. Sable's own translation wins as soon as it has one, and `locale.test.ts` then
asks for the entry to go.

Text that only Zobel has is not added to `src/locales` either. It lives in
`src/lib/zobel/locales` (English and German; other languages fall back to English) under the
key `zobel`, and `src/lib/zobel/locale.ts` adds it when a language loads.

## Features only Zobel has

Their code lives in `src/lib/zobel`. Sable's files only get the few lines that call it, listed
in the table above.

- **Marking chats as read by hand.** With the setting "Mark chats as read by hand" (Privacy)
  on, opening a chat sends no read receipt. The timeline keeps the receipt it would have sent
  and shows a "Seen" button below the messages; tapping it sends that receipt. Each chat can be
  set apart from the setting under its own settings (General, Access). Those per-chat choices
  sync, while Sable's settings sync is on, as the account data
  `io.github.lukreaner.zobel.manual_read_receipts`. Marking a chat as
  read from a menu, a notification or with Escape still works as in Sable. The code is in
  `src/lib/zobel/manual-read-receipts.svelte.ts` and `src/lib/zobel/SeenBar.svelte`.

  Tests: `src/lib/zobel/*.test.ts`, and in the browser `tests/e2e/zobel-seen.spec.ts` (when the
  app asks for a receipt) and `tests/e2e/zobel-seen-homeserver.spec.ts` (what a real homeserver
  then tells the other member of the chat).

- **Messenger look.** The setting "Look" (Appearance) offers "Messenger (like Signal and
  Beeper)", and Zobel starts out in it, with the list menu at the bottom, messages in bubbles
  and the last message under each chat (`src/lib/zobel/defaults.ts`). These are laid under the
  deployment's own `settingsDefaults` in `src/lib/deployment/deployment.ts`, so nothing anyone
  chose changes, and picking Sable's look still brings Sable's values back. The end-to-end tests start in Sable's look all the same, as Sable's tests expect
  it: the fixture in `tests/e2e/fixtures/test.ts` serves `config.json` with Sable's values as
  `settingsDefaults` unless a test sets `zobelDefaults` (`tests/e2e/zobel-defaults.spec.ts`
  does). `src/lib/zobel/chat-look.svelte.ts` marks `<html>` with `data-zobel-look` and, while a
  chat with a single other person is open, `data-zobel-chat="one-to-one"`; everything visual is
  in `src/lib/zobel/messenger-look.css`, which reaches into Sable's components by their class
  names. Choosing the look also sets Sable's `layout` to bubbles and `messagePreviews` to all;
  going back to Sable's look resets whichever of them nobody changed since. In place of the
  bar of spaces, `src/lib/zobel/SectionSwitcher.svelte` turns the list's title into a menu of all
  lists, and `src/lib/zobel/RoomRowTime.svelte` adds the time to each chat row. Messages of one sender
  stand six pixels apart, where Sable's bubble layout leaves two. With the setting
  `chatLookMenu` on `bottom`, that menu floats at the bottom of the list instead, next to a button for message search,
  which then leaves the list
  (`data-zobel-list-menu` on `<html>`). In the menu a space or a folder held still for a moment
  lifts and can be dragged to another place (`src/lib/zobel/hold-reorder.ts`); the order is
  stored with Sable's `applyDrop`, as dragging in Sable's bar of spaces stores it, and a space
  in a folder moves within its folder. The ticks before your last message in the chat list
  (`RowMessageStatus.svelte`) take `--zobel-tick-sent` (the colour of text) and
  `--zobel-tick-read` (blue) from `sable-fixes.css`, which the design editor can change.

  The note that there are new messages further up, which Sable draws as a bar in the accent
  colour across the top of the chat, is a pill floating over the messages here, of the same
  make as the button down to the newest message: an arrow with the count, and a tick to mark
  the chat as read. In either look the bar spells out its two actions ("Jump to unread", "Mark
  as read") only where the chat itself has room for them. Sable went by the width of the window,
  so in a chat that is narrow because the list stands beside it, as on an unfolded phone, the
  words wrapped letter by letter; `TimelineList.svelte` now asks the bar's own width with a
  container query. `tests/e2e/zobel-unread-pill.spec.ts` covers both.

  A reply shows what it answers as a quote card above the bubble (Sable's `.reply-preview`,
  restyled), and a message that mentions you, a reply to yours included, gets a ring around its
  bubble instead of Sable's tinted row with a bar, none in a chat with one other person. The row
  could not swing with `message-physics.ts`, which only moves what is inside a row.

  After a merge from Sable has touched the room list, the timeline or the message field, run
  `tests/e2e/zobel-look.spec.ts`, with `ZOBEL_SHOTS=<directory>` to also get screenshots to look at.

- **A changelog in the app.** Settings → About lists the latest releases
  (`src/lib/zobel/Changelog.svelte`), each with two parts: what Zobel changed, and what came
  from Sable with the merges since the release before, under Sable's release or as "not yet in
  a release of Sable". The data is [`zobel/changelog.json`](../zobel/changelog.json), which the
  app loads when the page is opened. `scripts/zobel/release.mjs` writes it from what it works
  out for the release notes anyway (see [Releases](#releases)) and keeps the twelve latest
  releases. The entries are in English, as the change files are; the headings are translated.
  Tests: `src/lib/zobel/changelog.test.ts`, `tests/e2e/zobel-changelog.spec.ts` and
  `node --test scripts/zobel/release.test.mjs`.

- **Measuring motion.** Settings → Developer → "Measure motion" (`src/lib/zobel/motion-recorder`)
  records up to 30 seconds of use: the time from frame to frame, the frames that took long with
  the scripts that took the time in them (the browser's `long-animation-frame` entries), and when
  a finger, a wheel, a scroll, the back gesture or another page came. No messages, names or rooms;
  a page is only its first part of the path. A pill at the top shows that it runs and stops it; it
  is added to the page directly, so it stays across pages, and takes clicks over an open dialog.
  The result is shown in short and copied as JSON, to see on a phone what a screen recording only
  shows from the outside, or saved as a file (`saveBytes`, on a phone through the system's dialog;
  stopped from the pill or by its time on another page, a toast offers the file).
  `back-gesture.ts` tells it of the gesture through `backGestureEvents`.
  "Always record in the background" (`motionRecordAlways`, per device) records all the time, without
  a pill, and keeps the last five minutes; frames are only measured for three seconds after
  something happened (a finger, a wheel, a scroll, the back gesture, another page), so an idle app
  draws nothing more for it, and the gap until it wakes is marked `rest`, not counted as a late
  frame. "Save what is there" saves the window without stopping; turning it off ends the recording
  and offers the file. The `(app)` layout starts and stops it.
  Tests: `src/lib/zobel/motion-recorder/summary.test.ts`, `tests/e2e/zobel-motion-recorder.spec.ts`.

- **The AppImage's icon on the desktop.** A Wayland desktop finds a window's icon through the
  desktop entry named like its app id (`io.github.lukreaner.zobel`), which an AppImage started as
  downloaded does not have, so KDE showed a yellow "W". `electron/src/zobel-desktop-entry.ts`
  writes a hidden one (`NoDisplay`, so a menu entry that Gear Lever or the like wrote is not
  doubled) with a copy of the icon on every start, pointing at where the AppImage is now. An
  entry of that name without Zobel's mark is left alone. The comparison includes the PNG
  contents so upgrades at the same path refresh an old logo. The AppImage also bundles the
  round Android icon variants under `resources/zobel-icons`. `electron/src/zobel-linux-icons.ts`
  accepts only installed IDs from Settings → Appearance → App icon, remembers the selected
  ID in the app data directory and supplies the window, tray and desktop entry. Restoring
  the default uses the packaged tray icon. External launcher entries can override this.

- **"New in Zobel" and the welcome.** Settings → "New in Zobel" (`src/lib/zobel/ZobelFeatures.svelte`)
  lists what Zobel adds that people notice, from [`src/lib/zobel/features.ts`](../src/lib/zobel/features.ts).
  Fixes and technical differences stay out; the README has those. A feature links to its
  settings by their key in Sable's settings registry, so the link finds a setting Sable moves to
  another page, scrolls to its row and lights it up (`?focus=`, as Sable's own search does);
  settings this device does not offer are left out. `features.test.ts` fails when a key no longer
  exists, which is the thing to look at after a merge. When a new feature with a setting comes
  in, add it there and its two texts under `zobel.features` in `src/lib/zobel/locales`.
  Each feature names the release it came with (`since`). Those of the newest release that
  brought any are marked "New" and come first in their group (`newestFeatureRelease()`), so a
  release with fixes only keeps the marks of the one before.
  The welcome (`src/lib/zobel/welcome/ZobelWelcome.svelte`) opens once per device, the first time
  the signed-in app is ready, which is after Sable's own setup (`/setup`, outside the app's
  layout). It only changes ordinary settings: the look (with `chooseChatLook`, as the settings
  page does), the list menu, `zobelMotion`, `keyboardMotion` (Android), `messagePhysics`,
  `manualReadReceipts`, `hideBridgeMessages` and `chatListStatus`. Finishing, skipping or
  closing it stores `zobel.welcome` in local storage; raising `WELCOME_VERSION` shows it to
  everyone again. End-to-end tests start welcomed unless they set `zobelWelcome`.
  After an update the welcome's place is taken by the update notes
  (`src/lib/zobel/welcome/UpdateNotes.svelte`, mounted by `ZobelWelcome.svelte`): on the first
  start of every newer version they list the changelog's entries of the releases since the version
  the device ran before (`zobel.lastVersion` in local storage; without one, this version's; Sable's
  changes only counted), and above them the features whose `since` lies in that range, each with
  its boolean and choice settings drawn in place from the registry and links for the rest. A
  version whose changelog and features are both empty opens nothing; development builds never do;
  finishing the welcome counts as having seen the version.
  Tests: `src/lib/zobel/features.test.ts`, `src/lib/zobel/welcome/update-notes.svelte.test.ts`,
  `tests/e2e/zobel-welcome.spec.ts`.
- **Stopping a scroll is no long press.** Sable times long presses itself (`LongPress`), so a
  finger put down to stop a list that is still gliding, and left there, opened the menu of the
  message or chat under it. `src/lib/zobel/scroll-stop.ts` notes in the capture phase when the
  page last scrolled and whether a finger went down within 120 ms of that; `LongPress.start`
  then does not start. This holds for every long press in the app, with or without Zobel's
  motion. Tests: `src/lib/zobel/scroll-stop.test.ts` and the second test of
  `tests/e2e/zobel-message-physics.spec.ts`.

- **Faces for chats without a picture.** Sable shows the people of a room in place of a missing
  picture only for a direct chat of several; every other room without one gets the symbol of
  its kind. Chats bridged from another network are no direct chats to Matrix and mostly have no
  picture, so a list of them was a column of the same symbol. Zobel's core names the people of
  every plain chat without a picture (`crates/sable-core/src/view/zobel_faces.rs`, asked by
  `room_info` and sent in Sable's own field `group_members`): the heroes the sync brings, or the
  members already in the store for a room of up to 100 people, never a request to the server.
  The bot of a bridge (`bridgebot` in the bridge state) is left out next to other people, the
  latest sender comes first. `src/lib/zobel/chat-faces.ts` decides what the app draws from that.
  In the messenger look a chat with one other person shows that person's picture, in the list,
  in the chat's header and among search's chat matches; a group shows two faces the way Sable
  draws a direct chat of several; a chat where nobody is known shows the first letter of its
  name. Voice rooms, forums and spaces keep their symbols, and so does Sable's own look, which is
  built around them. A bridge's portal only names the people who have written lately, so a quiet
  group can show a letter until someone speaks. Tests: the unit tests in `zobel_faces.rs`
  (`cargo test -p sable-core zobel_faces`), `src/lib/zobel/chat-faces.test.ts` and
  `tests/e2e/zobel-chat-faces.spec.ts`, which needs the core rebuilt.

- **Message field focus when opening a chat.** Sable focuses the message field of a chat opened
  from the list in the wide layout, which opens the keyboard on touch screens in the split view.
  The setting `focusComposerOnOpen` (Composer) is `auto` by default: only where the main pointer
  is not a finger (`src/lib/zobel/composer-focus.ts`). Tests: `src/lib/zobel/composer-focus.test.ts`
  and `tests/e2e/zobel-composer-focus.spec.ts`.

- **GIFs and images from the keyboard (Android).** The WebView tells keyboards that text fields
  only take text, so Gboard greys out its GIFs. `ZobelKeyboardImages.kt` declares the image types
  and hands an inserted image to the page as the `zobel-keyboard-image` event;
  `src/lib/zobel/keyboard-images.ts` pastes it into the focused field, and the message field
  attaches it like any pasted image. Test: `tests/e2e/zobel-keyboard-images.spec.ts` (the page side; the
  Kotlin side is only built by the release workflow).

- **App icons of Zobel's own (Android).** Sable lets Android and iOS users pick another launcher
  icon (Settings → Appearance → App icon) through `tauri-plugin-app-icon`: each icon is an
  `activity-alias` in the manifest, and choosing one enables its alias. Zobel replaces the main
  icon and adds icons of its own, listed in `src/lib/zobel/app-icons/icons.json` (`default` and
  `icons`) next to their SVG sources. The same SVGs are the previews in the picker; Sable's main
  icon stays selectable as `zobel_sable`. Wink is the primary icon, and the previous default
  remains available as `zobel_sticker`.
  [`scripts/zobel/app-icons.mjs`](../scripts/zobel/app-icons.mjs) renders the SVGs with
  Playwright's Chromium (resvg, which `tauri icon` would use, draws their noise and displacement
  filters differently) and then
  - writes the main icon to `zobel/android/res` with the names of Sable's (`ic_launcher…`, plus a
    one-colour layer for themed icons). `zobel.init.gradle` adds that directory to the `debug` and
    `release` build types, whose resources win over `main`'s, so Zobel's build uses it for the
    launcher and the splash screen while Sable's files stay as they are;
  - runs the plugin's generator for Zobel's other icons only, so Sable's resources stay untouched,
    and writes the manifest's aliases with Zobel's before Sable's;
  - writes the main icon for the other platforms the release builds: `zobel/desktop/icon.png`,
    `icon.ico` and `icon.icns` (a rounded tile), the Windows installer's header and sidebar
    (`nsis-*.bmp`, Sable's with Zobel's icon in place of Sable's logo) and the iOS icon set in
    `zobel/ios/AppIcon` (filling the square; iOS rounds it).

  ```sh
  node scripts/zobel/app-icons.mjs   # then commit zobel/android/res, zobel/desktop, zobel/ios, the manifest and res/mipmap-*
  node scripts/zobel/app-icons.mjs --platforms-only   # only zobel/desktop and zobel/ios
  ```

  Run it after changing Zobel's icons, and after a merge from Sable that rewrote the aliases
  between `APP-ICON ALIASES START` and `END` (`node --test scripts/zobel/app-icons.test.mjs`, which
  the release workflow runs, fails then). To add an icon, put its SVG (512×512, filling the square;
  launchers cut off the corners, so keep the motif inside a circle of radius 205 around the
  centre) into `src/lib/zobel/app-icons`, list it in `icons.json` with an ID starting `zobel_`, and
  name it under `zobel.appIcons` in `src/lib/zobel/locales`. Zobel's other icons are Android's
  only: the iOS app has Zobel's main icon, and its icon picker still offers Sable's.

- **The app starts with the list of chats on a phone.** Sable's setting "Restore last viewed
  room" (Sidebar, on by default) reopens the last chat when the app starts, which on a phone covers
  the list. `src/lib/zobel/start-page.ts` only lets it do that where the chat opens next to the
  list. Test: `tests/e2e/zobel-start-page.spec.ts`, which also checks that the chats tab of the
  bottom bar is the current one on that list.
- **Notification icon (Android).** Sable's drawable `notification_icon`, which notifications show
  in the status bar, points at `@mipmap/ic_notification`. `scripts/zobel/app-icons.mjs` renders
  `src/lib/zobel/app-icons/notification.svg` (named in `icons.json`, a white shape that Android
  tints) to a mipmap of that name in `zobel/android/res`, which replaces Sable's bird like the main
  icon does. `node scripts/zobel/app-icons.mjs --notification-only` redraws just that icon.
- **Search finds chats and people.** Sable's search page only looks through messages; names are
  looked up under "Navigate". `src/lib/zobel/ChatMatches.svelte` shows up to five chats whose name
  matches what was typed above the messages, with the matching of "Navigate" (`room-jump.ts`), so
  a chat with one person is found by that person's name. The search button of the floating list
  menu is named accordingly. Test: `tests/e2e/zobel-search-chats.spec.ts`.
- **Search opens with the keyboard.** Sable focuses the message search field only in the wide
  layout. `src/lib/zobel/search-focus.ts` focuses it on narrow screens too when search was opened
  by tapping a link, such as the search button in the chat list, so the keyboard comes up with it;
  coming back to search leaves it closed. Test: `tests/e2e/zobel-search-focus.spec.ts`.
- **Status of your last message in the chat list.** With the setting `chatListStatus`
  (Sidebar, off by default) `src/lib/zobel/RowMessageStatus.svelte` puts a clock in front of the
  message preview while your last message is still being sent and a tick once it has been, from
  the room list's `latest_event` (`own`, `sending`). Matrix has no "delivered" state. A double
  tick in the accent colour means someone else has read it (`zobel_read`). Sable's core puts other
  people's receipts only on the messages of an open timeline, but the sync brings them for every
  chat in the list and the SDK keeps them in the store. `crates/sable-core/src/view/zobel_read.rs`
  reads them for the row's latest event when it is yours, together with the events after it in
  the room's cache (someone who reacts puts the receipt on the reaction). Receipts of the room's
  service members and of bridge bots don't count, because some bridges have their bot read a
  message once it reached the other network. The SDK only redraws the list for your own receipts,
  so `watch_receipts` sends the room to the row refresh Sable uses for account data. Private
  receipts and people who turned receipts off never count as read. Tests: `src/lib/zobel/RowMessageStatus.svelte.test.ts`
  and `tests/e2e/zobel-list-status.spec.ts` (the clock only with `ZOBEL_E2E_HOMESERVER_PGID`).

- **Hiding what bridges write themselves.** With the setting `hideBridgeMessages` (Timeline, off
  by default) a chat bridged from another network leaves out everything its bridge's bot sent:
  notices such as "Successfully plumbed this room" and the bot's changes to the chat's name,
  topic and picture. `src/lib/zobel/bridge-bots.svelte.ts` reads who the bot is from the room's
  bridge state events (`m.bridge` and the older `uk.half-shot.bridge`, field `bridgebot`), for
  the open chat only and only where Sable's room list says the room is bridged. Sable's
  `isVisibleEvent` asks it, next to the settings that hide membership and topic changes, so
  everything that follows from visibility (grouping, date lines, the unread marker) is Sable's.
  The people on the other network have accounts of their own and are untouched; a bridge that
  speaks for them through its bot (relay mode) loses those messages too, and so do the bot's
  delivery errors. The preview in the list of chats comes from the core and still shows the
  bot's last message. What it leaves out stays readable: `HiddenBridgeNotes.svelte`
  (`src/lib/features/zobel`, under the "Seen" button in `TimelineList.svelte`) shows a note while
  the bot has written something newer than the reader's last "OK" in that chat, or of the last
  day where they never said it (`bridge-notes.svelte.ts`, on this device), and opens to show it.
  Tests: `src/lib/zobel/bridge-bots.test.ts` and `tests/e2e/zobel-bridge-messages.spec.ts`.
- **Read receipts of bridge bots.** Many bridges have their bot send a read receipt once a
  message has reached the other network, which put the bot's face under nearly every message.
  With `hideBridgeReceipts` (Timeline → read receipts, on by default) the same list of bots as
  above is taken off `read_by` in Sable's `visibleTimelineItems` (`withoutBridgeReaders`), so
  the faces under messages, their dialog and the readers at the foot of the chat all leave the
  bot out. The core's double tick in the list of chats already ignored bridge bots
  (`zobel_read.rs`). Test: `tests/e2e/zobel-bridge-messages.spec.ts`.
- **Mute low-priority chats.** Settings → Notifications → Mute low-priority chats
  (`muteLowPriority`, on by default) silences message alerts in Zobel, including mentions.
  It leaves calls, invitations and Matrix room rules alone. Returning a chat to normal priority
  or turning off this setting immediately brings its usual notification rules back into effect.
  Background push handlers use the same account and room tags as foreground notifications.
- **No dot for chats of low priority.** With `quietLowPriority` (Sidebar → unread badges, on by
  default) a chat of low priority (`chat-inbox.svelte.ts`) adds nothing to what the bar of spaces
  and the list menu show unread. The core adds up each list's unread chats into one total and
  names them (`unread_rooms`); where one of them is quiet, `sidebarUnread` adds the badges of
  the others again, as the core does, so nothing in the core changes. The list of chats itself
  still marks the chat. Tests: `src/lib/zobel/chat-inbox.svelte.test.ts` and
  `tests/e2e/zobel-chat-inbox.spec.ts`.
- **A notification opens its chat in the list you read in.** Sable opens a chat from a
  notification in the chat's own list, a chat with one person under "Direct messages", which
  then stayed the list on the screen for someone who reads everything under "Home".
  `src/lib/zobel/notified-room.ts` keeps it in the list the reader is in, if the chat is in
  it: the list on the screen when the app is running (`openNotification` in
  `src/routes/(app)/+layout.svelte`), or the list of the chat opened last when a notification
  starts the app (`src/routes/(app)/to/[...permalink]/+page.svelte`). A space keeps only chats
  that are in it. `src/lib/zobel/notified-room.test.ts` and
  `tests/e2e/zobel-defaults.spec.ts` cover it.
- **The arrow to the newest message goes away by itself.** When a notification is tapped whose
  message is not among the newest ones the chat has loaded, Sable opens the chat around that
  message (its "unread" mode) and holds it there, so that it does not return to the newest
  messages at once. That hold never ended: the chat did not go back to following its newest
  messages by itself, and the arrow to them stayed until it was tapped, also at the very end.
  In `src/lib/features/room/timeline/TimelineList.svelte` the hold now ends once the reader
  has touched the chat, last moved toward newer messages and is at the newest one
  (`readingOn`), or when the
  message the notification led to is the newest one. `tests/e2e/zobel-notified-arrow.spec.ts`
  covers it.
- **Motion and touch feedback like an app.** Sable's phone layout animates the way websites do:
  sheets fade in place, list and chat move side by side on one strip, a slide after a drag starts
  over with a fixed curve, and the chat is built while it already slides in. The setting
  `zobelMotion` (Appearance, on by default) changes that; off gives Sable's behaviour back.
  - `src/lib/zobel/motion.css` holds everything visual, under `<html data-zobel-motion="on">`, which
    `trackMotion()` in `src/lib/zobel/motion.svelte.ts` sets (called from `trackChatLook()`): sheets
    rise from the bottom edge, the chat slides over the list, which stays behind and darkens, a
    gentler curve, messages fade in, and a press shows without a fade. Like `messenger-look.css`
    it reaches into Sable's components by their class names.
  - `src/lib/zobel/drawer-motion.ts` listens beside Sable's own touch handlers in
    `MobileNavDrawer.svelte`. It writes how far a finger has dragged the strip
    (`--zobel-drawer-progress`) and, when the finger lets go, a duration and curve that carry on at
    the finger's speed (`--zobel-slide-ms`, `--zobel-slide-ease`). Where the strip ends up stays
    Sable's decision; the module repeats that rule only to know how far the slide has to go.
    It runs for every move of the finger, so it reads nothing from the page then (what it needs is
    measured when the finger goes down), and it writes the progress on the list only, in a
    property registered with `inherits: false`; the list's shade asks for it with `inherit`. Written
    on the strip as an ordinary custom property, it made the browser work out the styles of the
    chat and the list again on every move, longer than a frame on a phone.
  - `src/lib/zobel/chat-drawn.ts` makes a chat opened from the list wait until it has put
    something on the screen, at most 400 ms, before it slides in. `tap-feedback.ts` keeps the
    tapped row pressed meanwhile, and answers taps on switches and reactions with a short tick.
  - `src/lib/zobel/TimelinePlaceholder.svelte` stands in for Sable's `TimelineSkeleton` in the
    timeline: a few plain lines that only show when loading takes longer than a moment, instead
    of a screenful of real message components. This one is not behind the setting.
  - `src/lib/zobel/list-motion.ts`: chats that change places in the list glide there, and a
    chat's first messages and each message arriving at the newest end fade in. The timeline
    measures its rows, so only opacity is animated. Messages above a new one still move up in
    one step; changing that needs Sable's `timeline-window.ts`.
  - Going from a tab of the bottom bar back to the chats lands on the list with the last chat
    still behind it, and Sable slides that chat away while the tab page fades. `trackMotion()`
    marks the page with `data-zobel-jump` for that navigation, and the list is simply there.
  - Changing tabs (`motion/tab-switch.ts`): Sable freezes the page in a view transition until
    the next tab has loaded, fades the old one out, waits and fades the new one in, a third of a
    second on top of the loading. `tabTransition()` in `src/lib/ui/tab-transition.ts` asks
    `tabsSwitchAtOnce()` and then stays out of it: the tab is there when it has loaded, eased in
    by a fade too short to wait for (`tabArrived()`, called from `trackMotion()`), and the bar's
    marker goes to the tapped tab the moment it is tapped (`tabTapped()`, called from
    `tap-feedback.ts`), not only once that tab is there.
  - `SeenBar.svelte` keeps the place of the "Seen" button free in an unread chat from the start,
    so the messages do not jump up when the button shows a moment after them.
  - One spring for everything. `src/lib/zobel/motion/spring.ts` is the only place that knows how
    things move: three springs (`surface` for whatever covers the screen, `control` for small
    things under a finger, `pop` for things that want to be noticed) and the arithmetic that
    turns a spring, a distance and the finger's speed into a duration and a `linear()` curve.
    `trackMotion()` writes the curves onto the page as `--zobel-spring-<name>` and
    `--zobel-spring-<name>-ms`, so the stylesheet and the scripts use the same ones, and
    `motion.css` points Sable's own curve tokens for moving things (`--ease-smooth-out`,
    `--ease-slide`, `--motion-easing-emphasized`) at the surface spring. A move that follows a
    finger is planned when the finger lets go (`springPlan()`), so it carries on at that speed;
    a surface flicked harder than its spring could brake gets a stiffer one instead of
    overshooting. Surfaces come and go as transitions, not as fixed animations, so one that is
    sent back on its way turns round from where it is. (The library Sable uses for dialogs waits
    for transitions as it does for animations before it removes a closed one.)
  - `src/lib/zobel/motion/on.ts` has `motionOn()`: the setting is on and nobody asked for less
    motion. Every hook in Sable's code below does nothing while it is false.
  - Sheets (`motion/sheet-motion.svelte.ts`, used by Sable's `BottomSheet.svelte`): a sheet let
    go of carries on at the finger's speed, gives a little when pulled up past its place, and
    the page behind brightens with the finger instead of after the sheet has gone.
  - Menus open where the finger is (`motion/float-menu.ts`). On a phone Sable shows every menu
    as a sheet from the bottom edge. `ActionMenu.svelte` asks `menusFloat()` and then uses its
    floating menu there too, marked `menu-floats` (also next to the chat list where the pointer
    is a finger, as on an unfolded foldable): `motion.css` gives it rows a finger can hit and
    lets it grow out of the corner nearest to what was touched. For a side menu, Bits UI shifts
    vertically and flips sides. When neither side fits, `motion.css` uses the width Bits UI reports
    after padding to let the menu or submenu overlap its anchor. It keeps clear of the system's bars
    (`floatPadding`), which Sable's `collisionPadding` does not know of: a menu pushed to the top
    of the screen would otherwise sit under Android's status bar. `menusFloat()` is only true once
    `trackMotion()` has run (`motion/tracking.svelte.ts`), so Sable's component tests, which show
    a menu on its own, still see Sable's sheet. A layer behind it
    (`zobel-menu-catch`) takes the tap that closes it, so that tap does nothing else, and the
    menu holds an entry of the history like a sheet, so the back gesture closes it. Items of a
    floating menu run once that entry is gone (`held` in `action-menu.ts`), as items of a sheet do.
  - A long press on a message (`ZobelMessageMenu.svelte`, which `MessageDialogHost.svelte`
    renders in place of Sable's `MessageActionSheet`): in the bubble layout this is
    `ZobelMessageFocus.svelte`. Both sit beside Sable's own in
    `src/lib/features/room/messages`, since they use parts of that feature and the shared
    folders, `src/lib/zobel` among them, may not import from a feature. The message stays lit while the chat dims, moves up if it has to make
    room, the reactions pop up above it and the menu grows out below it, on the side the message
    is on. The dimming is one element with a hole, and the message is moved by what is inside
    its row, so nothing is copied and the timeline's measurements stay right;
    `motion/message-focus.ts` works out the places. `timeline-row.svelte.ts` hands over the
    message that was pressed (`source`). Pressed low on a tall message, the reactions go just
    above the finger instead (`motion/press-point.ts` remembers where the last press was), and
    the hole reaches 2 px past the bubble so the ring of a mention stays lit. Everywhere else
    Sable's sheet is used. A right-click opens Sable's context menu at the pointer; pushed up near
    the window's bottom, its reactions float just above the pointer (`reactions-near.ts`,
    `sable-fixes.css`).
  - Pages that cover another (`motion/push-motion.ts`): a thread over its chat, a page of the
    settings over their list, the settings over the app. Sable's `SwipeBack` and `panelIn`/
    `panelOut` (`src/lib/ui/swipe-back.svelte.ts`, `src/lib/ui/motion.ts`) call into it: the
    page on top moves with the surface spring and leaves at the finger's speed, and the page
    behind stays back a little, dimmed, and comes forward as the finger pulls
    (`--zobel-back-progress`, a registered property that stays on that one element). Sable hides the chat the
    moment a thread covers it; here it stays visible, since it is what the thread slides over.
    On a phone the settings come in from the side, and swiping their list away moves all of
    them, not the list over an empty background. (Sable takes the list out of the page and
    puts it back in when a page opens over it; `@starting-style` in `motion.css` makes the new
    one set off from where the old one was, instead of standing in its place behind at once.) They are a page of their own there, so the page
    they were opened from is gone when they start to move: `motion/page-push.ts` (SvelteKit's
    `onNavigate`) has the browser keep a picture of the old page under the new one for the
    length of the move, a view transition that `motion.css` runs by `data-zobel-push`.
  - A picture opens out of its place in the chat (`motion/viewer-motion.ts`). Nothing in Sable's
    viewer is changed: the module watches for the viewer to be put into the page and taken out.
    When it comes, a copy of the picture that was tapped flies to where the viewer shows it and
    gives way to the real one once that has loaded; when it goes, the viewer's own picture flies
    back to the picture in the chat if that is in sight, and fades otherwise.
  - The keyboard (Android; setting `keyboardMotion`, "Move with the keyboard").
    The edge-to-edge plugin makes room for the keyboard by padding the view the WebView sits in,
    the moment the keyboard starts to move, so the message field jumped up and waited above a
    gap, and jumped behind a keyboard that was still there on the way down.
    `ZobelKeyboardMotion.kt` (called from `MainActivity.onWebViewCreate`) tells the page how the
    keyboard is going to move: from which height to which, how long, and the system's own curve
    as samples. For the way up it keeps the WebView at its full height until the keyboard has
    arrived, with a bottom margin that takes back the plugin's padding. `motion/keyboard-ride.ts`
    then moves what sits above the keyboard (the chat below its header, a thread, sheets, the
    bottom bar) along that path as one animation, and lays it out anew whenever the layout
    changes under it (`resize`). The app only does its part while the page has asked for it, and
    lets go of the WebView by itself if a keyboard never reports its end. None of this could be
    tried on a device before it was released; the setting is there in case a keyboard or a
    WebView behaves differently.

    Two things the unfolded Fold showed. The activity declares
    `android:windowSoftInputMode="adjustResize"`: without it Android chose to pan the whole
    window up to the field, as the WebView it holds at full height reaches under the keyboard,
    and the page, list and all, slid up and back after the keyboard had arrived. And the page
    keeps room at the bottom for the system's bar (`--safe-area-inset-bottom`; the taskbar of an
    unfolded phone, the gesture line otherwise), which the plugin gives to the keyboard once it
    is up. Coming up from no keyboard, the field therefore rises by the keyboard's height less
    that room, where it used to rise by the whole height and then drop back.

    The slide up and back stayed after `adjustResize` (Zobel 0.17.0, unfolded Fold, Android 17):
    it was the WebView itself. From version 139 the WebView shrinks its visual viewport for any
    keyboard inset it is handed and pans the page to keep the focused field in sight; while it is
    held under a rising keyboard it gets one, so the page went up twice as far as the field and
    snapped back once the WebView was let go. `ZobelKeyboardMotion.kt` therefore hands the
    WebView its insets with the keyboard's set to nothing. The plugin's padding is what makes
    room for the keyboard, as before, so nothing else changes.

  - The back gesture (Android 14 and later). `ZobelBackGesture.kt` has a back callback of its
    own, which tells the page where the finger is. Android tells a gesture to whichever callback
    was registered last, and Tauri and the WebView's wrapper register theirs too, so this one is
    registered when the page says it is ready (`__zobelBackNative.ready()`), which is after all
    of them. When the gesture ends it does what `MainActivity`'s callback does: it asks the page
    (`__sableAndroidBack`) and puts the app in the background if the page has nowhere to go.
    `motion/back-gesture.ts` hands the finger's place to the page on top as the swipe it already
    knows, with touch events made for the purpose: the chat over the list, a thread, a page of
    the settings. The chat previews the list only when its history entry leads back there.
    Tapping the current bottom tab again leaves that history alone. The tab transitions and
    room navigation share the routes and history rules in `mobile-navigation.ts`. After a page
    change the old gesture can no longer pop the new page. The finger that makes the gesture
    is on the page as well, until the system takes the gesture for its own and the page hears of a cancelled touch. Sable's pages know one
    finger at a time, so that cancellation, coming late, would end the swipe made for the
    gesture. The finger is therefore cut off when the gesture is announced: the page is told at
    once that it is gone, and a listener before all others drops what it does after that.
    Whether a phone announces the gesture at all can only be seen on that phone. Settings →
    About therefore says, below the changelog and once there was a back, how many gestures
    Android announced since the app started, how many a page went along with, and how many
    moves were reported (`backGestureSeen()`).
    When the system reports "back", `android-back.ts` asks `endBackGesture()` first. A thread
    or settings page is let go like any swipe and closes as it does for a finger. The chat over
    the list always goes back, whatever the swipe looked like, so that the app and the system
    agree on what "back" did, and the strip slides on from where the finger left it at the
    finger's speed, at twice the pace of the spring that slides a chat in (`BACK_PACE`, to try
    out). That slide starts at once (`slideToList()` in `drawer-motion.ts`): the strip
    and the list behind it get a transition to where they end up anyway, which the compositor
    runs, and the app goes back a frame later. Sable only lets go of the strip once the app has
    gone back, or it would head back to the chat, and on a phone going back took long enough
    that the chat stood still in between. `window.__zobelBack` has the three calls the app makes and `end`, which is
    what `android-back.ts` calls and lets a test play the whole gesture. Android 14 and 15
    only report the gesture's progress to an app that asks for it, hence
    `android:enableOnBackInvokedCallback` in the manifest. A back that no gesture announced (the
    back button, or a system that reports nothing) still lets a page of the settings slide away
    instead of cutting to the list: `endBackGesture()` gives it the shortest of swipes.
  - The list of chats on a phone marks no chat as open. Sable keeps the open chat marked, which
    lit two rows when another was tapped. As in iOS, the tapped row stays lit while its chat
    covers the list, and fades once the list is back. A tap also no longer leaves the row looking
    hovered, which Sable shows for keyboard focus. Next to the chat, where the mark belongs, it
    moves the moment another row is tapped.
  - Where the chat stands next to the list, `tap-feedback.ts` fades the messages out when another
    chat is tapped and `list-motion.ts` fades the new ones in, so one chat dissolves into the next
    instead of cutting to an empty pane. A message that arrives or is sent rises into place.
  - Messages swing when the chat is scrolled fast (`src/lib/zobel/message-physics.ts`, setting
    `messagePhysics`: off, light, medium by default, strong). As in the message lists of iOS, each
    message stays behind the scroll by a share that grows with its distance from the finger, and
    a spring pulls it back; rows may be pulled apart but are held before they overlap. Only what
    is inside a message is moved, with `translate`, since the timeline measures the row and its
    first element. The lines between messages swing with them: a line about the room (who
    joined, what was renamed) moves everything in it, and the day, "new messages" and "read up
    to here" are told their lag in `--zobel-lag`, which `motion.css` applies to their text and
    to the rules beside it, which are no elements. A row with nothing to move takes no part,
    so it cannot hold back the rows beyond it. The browser scrolls by itself and this runs a frame behind on the thread that
    also builds the messages, so it can stutter on a busy phone, hence the strengths. A frame
    only writes: positions are read in the resize observer and in the scroll event's capture
    phase, when the browser has them at hand, and a row keeps its `translate` until everything is
    at rest, because giving it and taking it away each cost a layout. Only a scroll that a
    finger or a wheel made, or the glide after them, moves the messages. The app scrolls the
    chat too: a moment after a glide it takes rows it no longer needs out of the list and puts
    the position right, and it keeps the newest message in view when the list grows. Taken for
    scrolls, those made every message jump down and back up after the chat had come to rest
    (Zobel 0.15.1). At the start and the end of the chat the browser stops the scroll dead, with
    the messages still behind it; they carry on toward their places at once (`landing()`),
    faster the further they lag, and go past them by a couple of pixels when the strength is
    light, about ten at medium (as in Zobel 0.15.0, which felt right) and more when strong. Left
    at rest they stood still and crept back, which felt dead (0.15.1). A frame moves the springs
    by 20 ms at most, so that a late frame slows them down instead of making them jump. While
    they swing, the scrolling element carries `data-zobel-swinging`. At either end a fling then
    lands on the messages alone so that `edge-stretch.ts` does not scale the whole chat as well.
    A finger can still pull past either end. Remeasuring the same row keeps its spring and its
    entry in the set of moved rows, and rows that leave the window give up their styles at once.
    Tests in `scroll-landing.test.ts` cover both ends and remeasurement. `motion.css` hides the
    bar of actions a pointer over a message shows: it sits on the message under the pointer,
    where the swing is held still, and hopped from message to message while the rest swung. `timelineMotion` in `list-motion.ts` starts it together
    with the fades.
  - The list of chats stretches at its ends. The page has `overscroll-behavior: none`, and a
    list that passes a pull at its end on to the page gets no effect of its own, so it stopped
    dead. `motion.css` gives the list `overscroll-behavior-y: contain` (not behind the setting),
    which keeps the gesture on the list and lets Apple's systems show their bounce there.
    Android's WebView was announced to stretch such a list by itself from version 144 on
    (Chromium's "overscroll effect on non-root scrollers"), and Zobel relied on that at first;
    on the phone it was tried on, the list stopped dead all the same. So everywhere but on
    Apple's systems (`browserStretches()` in `src/lib/zobel/edge-stretch.ts`) that module
    stretches the list itself with the numbers of Android's `EdgeEffect`: about three percent
    at most, taken up from a pull or from the speed of a glide, let go by a spring. The speed it
    takes up is held below what would stretch the list to its end within one frame, so that even
    after the fastest flick the stretch opens over a few frames (`absorbed()`). It sets the
    list's `overscroll-behavior-y` to `none` while it does, so a browser's own effect cannot
    come on top. It scales the scrolling element as a whole and cuts it off with `clip-path`
    where it would grow over its neighbours. Scaling or moving what is inside it instead would
    mislead Sable's `VirtualWindow`, which measures the rows against the element on every
    scroll.
  - A chat stretches at its ends the same way: at the newest message, pulled further, it gives
    a little and springs back, where Sable's stops dead. `timelineMotion` in `list-motion.ts`
    attaches the same `edgeStretch` to the element that scrolls the chat (behind the setting,
    like the rest of what it starts). A chat is also scrolled by the app, step after step while
    pictures arrive below or a new message comes in, as fast as any flick. So the module only
    takes up a glide that a finger or a wheel set off, and that has gone on without a pause
    since; that holds for the list of chats too. A finger only counts once it has moved the
    list up or down: after a tap, as on the arrow down to the newest message, the chat is
    scrolled by the app and arrives without giving.
  - A space's banner scrolls away with its list (`src/lib/zobel/banner-away.ts`, `.css`). Sable
    puts the banner above the element that scrolls the list. Zobel lays it over the start of the
    list instead, which keeps room for it at its top, and moves it up with a scroll timeline as
    far as the list has scrolled, until only the list's title is left; the title stays and takes
    the list's colours. A timeline runs in the same frame as the scrolling, on the compositor.
  - [`scripts/zobel/postcss-hover.mjs`](../scripts/zobel/postcss-hover.mjs) is a PostCSS plugin
    that moves every `:hover` selector into `@media (hover: hover)`, so nothing stays lit after a
    tap on a touch screen. It covers the hover rules Sable adds later as well. Rules that reveal
    something (opacity, display, filter …) are left alone, since a tap is the only way to them on
    a touch screen. This one is not behind the setting.

  Tests: `src/lib/zobel/drawer-motion.test.ts`, `src/lib/zobel/list-motion.test.ts`,
  `src/lib/zobel/message-physics.test.ts`, `tests/e2e/zobel-message-physics.spec.ts`,
  `src/lib/zobel/edge-stretch.test.ts`, `tests/e2e/zobel-edge-stretch.spec.ts`,
  `node --test scripts/zobel/postcss-hover.test.mjs` and, in the browser,
  `tests/e2e/zobel-motion.spec.ts`. Run the last one after a merge from Sable has touched
  `MobileNavDrawer.svelte`, `DialogFrame.svelte` or the room list.

- **Native animations (removed again).** From 0.32.0 to 0.36.0 an experimental setting
  (`scrollSwipe`) made what follows a finger a scroll that snaps, carried by the browser, and in
  0.36.0 a chat grew out of its row in the list. On the tester's phone both felt worse than
  Zobel's own motion, once the chat itself had stopped stalling (0.35.0), and they were taken out
  in 0.37.0. Lessons kept for another time: Chrome snaps to where an element is drawn (snap points
  only on elements that do not move), a `ResizeObserver` reports once as it starts, an inner
  scroll with `overscroll-behavior: contain` hands nothing on to an outer one, and a test that
  reads frames on the page's thread misses those the compositor plays while that thread is busy.
  What is left: `src/lib/zobel/motion/morph.ts` (one spring moving several things in the
  compositor, sent elsewhere at any moment from where it is at its speed; `morph.test.ts`), not in
  use.

- **A chat that scrolls without stopping.** Measured on a phone (Settings → Developer → "Measure
  motion") and in Chrome's traces against a production build, Sable's chat stopped for 50 ms and
  more while scrolling: rows built in a block of 40 inside the scroll event, the window built
  anew when older messages came, and, above all, the whole chat styled anew when a few rows were
  added. Changes, each measured (`~/scratch/smooth1211` on the VM, 4× slowed CPU): restyled
  elements −61 %, style time −52 %, time in long tasks −56 %, the largest block 521 → ~310 ms.
  - `ChatBackground.svelte` marks its parent `with-chat-background` instead of
    `:has(> .chat-background)`, which set inherited custom properties: each change of the chat
    column's children made Chrome restyle all of it (`allDescendantsMightBeInvalid`).
  - The bubble's tail (`messenger-look.css`) uses `.item.group-end`, set in `TimelineList.svelte`,
    instead of `.item:not(:has(+ .item.collapsed))`, which made Chrome ask every row again for
    each row added.
  - `timeline-window.ts`: rows are added `STEP` (10) and taken away `DROP_STEP` (20) at a time,
    a frame apart (`stepToward`, `stepLater`), when following the reader (`extendWindow`),
    settling after a fling (`settle`) and when older messages arrive (`applyPending`, which now
    finds the first row that is still there rather than the first row, a day's divider whose key
    changes). New rows are measured by the resize observer after the frame's layout instead of a
    forced layout. Anchors are looked up by key in a map. (A smaller first window, a screen and a
    quarter, brought nothing measurable and broke Sable's anchoring tests; left as Sable has it.) Sable's tests that pinned the old sizes are adjusted.
  - The "jump to newest" control (`TimelineList.svelte`) stays mounted and is shown and hidden
    by a class (`shown`, `inert`, `aria-hidden`), instead of being built with its tooltip and a
    `fly` transition each time it appeared mid-scroll.
  - Message physics waits up to 40 ms for the resize observer to measure changed rows instead of
    forcing a layout in its frame (`STALE_WAIT_MS`).
  - Settling after a fling (`timeline-window.ts`, `scheduleSettle`) waits, for a second at most,
    until the messages have stopped swinging (`data-zobel-swinging`) and the chat's end has stopped
    giving (`style.scale` from `edge-stretch.ts`): what it builds anew, and what came in meanwhile
    (`applyPending`), held them up for a few frames right where the reader arrived at the end.
  - Message physics swings only what is on the screen and a fifth beyond (`SWING_MARGIN`, was half
    a screen and more), written in half pixels. Measured, the writes themselves are cheap (under
    5 ms for 660 of them); a profile taken with Chrome's CPU throttling put far more on `show()`,
    an artefact of the throttling.
  - "Measure motion" records per frame how long the page's thread worked on it (`mainMs`, from a
    message posted in the frame) and the setting Liquid glass.
    Not the cause, though suspected first: Liquid glass (was off), message physics (the stutter
    stayed without it), Native animations (stayed without them).

- **Text in attachments.** `src/lib/zobel/ai/ocr` indexes documents, screenshots and
  scans. Tesseract Classic and both LSTM models run in a local worker.
  The optional [Mistral OCR API](https://docs.mistral.ai/studio/document-processing)
  uses `mistral-ocr-latest` and the existing device-local Mistral key. Choosing the
  model lets you submit a manual selection once or explicitly enable automatic OCR
  per room. Each file type has its own activation timestamp, stored for this account
  on this device. The worker checks visible rooms on sync and after startup. It checks
  permissions again before sending. It records an opaque, account-scoped fingerprint
  in IndexedDB before each automatic request, so overlapping windows, clearing the index
  and lost responses do not cause repeated automatic charges on that device.
  Zobel sends the full decrypted file, including metadata, and requests up to 30 PDF pages.
  It never retries billable requests automatically. The local indexer and draft checks
  cannot use this API. The opt-in encrypted account event
  `io.github.lukreaner.zobel.ocr.v1` stores recent extracted text, model identifiers,
  timestamps, hashed references and sync settings. It excludes credentials and files.

- **Local image search.** `src/lib/zobel/ai/vision` adds optional visual matches to
  `src/lib/features/search/SearchView.svelte`. Enable it in Settings → AI. The search
  model (139 MB) uses [multilingual CLIP](https://huggingface.co/sentence-transformers/clip-ViT-B-32-multilingual-v1)
  and its linear projection. The image model (89 MB) uses [CLIP ViT-B/32](https://huggingface.co/Xenova/clip-vit-base-patch32).
  Downloads from Hugging Face require explicit action. `models.ts` pins revisions, sizes and
  SHA-256 digests, then stores verified files in IndexedDB. ONNX Runtime runs a single
  WebAssembly thread in a dedicated worker. It releases one encoder before loading the
  other and terminates after 45 seconds of inactivity. Changing either embedding space
  requires a new index version.

  Start a manual scan or opt into automatic indexing while the app runs. Charging and Wi-Fi
  restrictions pause indexing when the device cannot report the required state. Scans
  use local attachment pages and fetch eligible previews through Matrix, which may require
  downloading an original. Spoilers, hidden media and rooms the account has left are
  excluded. Up to 10,000 images are considered. Search ranks 512-dimensional quantized
  embeddings by cosine similarity, applies room, sender, file and time filters, and skips
  semantic results for filters the attachment index cannot evaluate.

  A device key protects cached vectors in IndexedDB. Synchronization is a separate opt-in
  on each device. The encrypted account document `io.github.lukreaner.zobel.clip.v1`
  contains only hashed media references, vectors, timestamps, account ID and size setting.
  Sync the most recent 50 to 10,000 images (default 500). A smaller setting reduces transfer
  and can help with homeserver request limits. The receiving device needs the local message
  history and the search model. Images and filenames never go into the sync document.
  Clearing an index while sync is enabled publishes a deletion timestamp. Search quality
  depends on how closely the subject matches the query and on the image crop.

- **Reminders and chats put off.** `src/lib/zobel/reminders/reminders.svelte.ts` keeps them per
  account in `localStorage` (`zobel-reminders:<user_id>`) and syncs them sealed
  (`io.github.lukreaner.zobel.reminders`, merged entry by entry). A reminder quotes its message,
  so it only syncs where the account has the key for its data (`src/lib/zobel/sealing.svelte.ts`);
  the core refuses to write it otherwise. On Android `native-reminders.ts` hands them to the
  notification plugin's alarms, which ring with the app closed and after a restart; without the
  permission for exact alarms they may be a few minutes late. Elsewhere `ZobelReminders.svelte`
  raises them while the app runs. A chat put off comes back with a new message, and its reminder
  goes once the reader has answered. Test: `tests/e2e/zobel-reminders.spec.ts`.

- **Times in messages.** `src/lib/zobel/dates/find-dates.ts` finds them on the device, in German
  and English, counted from when the message was sent. A day alone and a bare "15:30" are left
  alone: a wrong hit is worse than a missed one. `date-marks.ts` underlines them with the CSS
  Custom Highlight API and tells a tap by its place, so the message's markup stays as it is.
  A tap offers reminders, Sable's calendars and the device's (an `.ics` file, on Android the
  calendar's own form). Setting: `tapDates`.

- **Voice messages in search.** `src/lib/features/zobel/search` looks through the transcripts. They
  only know their event, so chat, sender and time come from the search index (`has:audio`).

- **Translating messages.** `src/lib/zobel/ai/translate` translates a message when the reader asks
  for it, on the device or with the provider chosen under Settings → AI (`/chat/completions`, or
  Gemini's `generateContent`), and shows the answer as plain text. Kept per account, the newest 500; an edited message
  is translated anew. Syncing (`io.github.lukreaner.zobel.translations`) is opt-in on each device
  and sealed only. Test: `tests/e2e/zobel-translate.spec.ts`.

  On the device (`translate/device`) it is Firefox's translator: Bergamot
  (`@browsermt/bergamot-translator`, MPL-2.0) in a classic worker, loaded with the first
  translation and gone 45 seconds after the last, with at most two models at a time. The models
  come from the catalogue Firefox uses (Mozilla's Remote Settings, collection
  `translations-models`), 20 to 50 MB for each direction to or from English, after a tap that
  names the size; other pairs go by way of English. `models.ts` checks size and SHA-256 against
  the catalogue and keeps the files in IndexedDB. The models translate one language each, so
  `detect-language.ts` guesses the message's by script, letters and common words, and the card
  lets the reader correct it. The test for it runs with `ZOBEL_E2E_BERGAMOT` pointing at the
  models.

- **One person, one chat.** `src/lib/zobel/people/people.svelte.ts` keeps which rooms are one
  person's (sealed only, `io.github.lukreaner.zobel.people`). The open chat stays one room, with
  its own receipts, unread line and message field. `PersonChat` subscribes to the other rooms'
  timelines and `merge.ts` puts their messages in as rows without an event id, so everything
  that reads the open room's list passes them by; `ForeignMessage.svelte` gives them the actions
  of their own room. Nothing older than the least loaded of the histories is shown, so there are
  no silent gaps. The network is the core's `bridge`, or the prefix of the bridge's account names
  (`network.ts`), as sliding sync does not ask for bridge state. Test:
  `tests/e2e/zobel-people.spec.ts`.

- **The widget.** `plugins/tauri-plugin-zobel-home` has the widget for Android's home screen and the
  calendar's form. `HomeWidget.svelte` hands it up to 20 chats whenever the list changes and the
  pictures it asks for; while the app is closed, the push plugin tells it of new messages by a
  broadcast to a class by name. Text stays out with the app lock on, or where notifications hide
  it. A tap carries the extras of a message's notification, so the app opens the chat the same
  way. The Kotlin can be checked with `kotlinc` against `android.jar` and the resources with
  `aapt2`.

- **Bars above the tab bar.** On a phone the bar of a running call and the voice message that
  plays on sit in `.zobel-bands` (`SidebarNav.svelte`). Without liquid glass that element is
  `display: contents`, and they are Sable's bands between the list and the tab bar. With it
  (`liquid-glass.css`) they float as capsules over the list; the element's measured height
  (`--zobel-bands-height`) keeps the list's end and its floating menu clear of them.

- **AI: voice messages to text.** Settings → AI (`src/lib/zobel/ai/AiSettings.svelte`) is
  Zobel's page for AI features. The first: with an engine chosen, voice messages get a
  "Transcribe" button (`VoiceTranscript.svelte`, under the player in `MessageBody.svelte`).
  Bridges do not always mark voice messages (mautrix-signal sends Signal's voice notes as plain
  audio files), so `speech.ts` offers the button for every audio message without a title or
  artist. The transcript shows as a card under the message, folds away and is kept on this device in
  `localStorage`
  (`zobel.ai.transcripts:<user_id>`, keyed by event ID, the latest 500). Old unscoped entries
  are adopted when their messages appear in an account. The settings are in
  `localStorage` too (`zobel.ai`), on purpose outside Sable's settings, so API keys never reach
  its sync, export or account data. `transcripts.svelte.ts` fetches the voice message the way
  the player does (`loadMediaUrl`, so it is decrypted), and runs one transcription at a time.
  "Dictate with Whisper" in the same settings enables a separate composer microphone.
  The local Whisper queue handles the recording regardless of the voice-message engine.
  Finishing appends text to the draft. Cancelling or changing rooms discards the result.
  Dictations never enter the transcript cache.

  "Sync transcripts" is opt-in per account on each device. `transcript-sync.ts` merges
  recent entries by Matrix event ID and transcription time in a single encrypted account-data
  event (`io.github.lukreaner.zobel.transcripts`). It syncs text, language, engine and timestamp,
  excluding audio, credentials and collapse state. The account-wide size setting defaults to
  40 kB. It caps the UTF-8 snapshot before encryption at 10, 20, 40, 100, 250 or 500 kB.
  Newer transcripts take priority. Lowering the limit keeps local copies, and raising it can
  bring older cached entries back into sync. Pending changes survive a failed upload.
  The encrypted request is larger, so a server may require a smaller setting.
  Readers can keep their engine off.
  `crates/sable-core/src/sealed_account_data.rs` checks the owner and refuses plaintext writes
  for this event even if the key becomes unavailable during a write. Clearing the cache with
  sync enabled publishes a deletion timestamp so older cached entries stay deleted.
  With sync off deletion only affects this device.

  There are three engines:
  - **API** (`providers.ts`), on every build: the voice message's own file goes straight from
    the app to OpenAI, Mistral, Groq or any OpenAI-compatible server
    (`POST <base>/audio/transcriptions`, a form with `file`, `model` and `language`), or to
    Gemini (`models/<model>:generateContent` with the audio inline; `*-transcribe` models get
    `audioTranscriptionConfig`, others a prompt). All of them answer browsers (CORS), checked
    in November 2026.
  - **Whisper** (`plugins/tauri-plugin-zobel-ai`, Rust, `whisper-rs` 0.16 = whisper.cpp 1.8.3),
    in the native apps. The app decodes the message with the web view
    (`audio.ts`: `decodeAudioData` at 16 kHz, mixed to mono 16-bit PCM) and hands it over as
    base64, since Android's IPC carries no raw bodies. The plugin downloads whisper.cpp's
    quantized models from Hugging Face through Sable's HTTP setup (`sable_core::tls::apply`; on
    Android a bare reqwest client falls back to rustls's platform verifier, which nobody
    initialises there and which panics, and the release build aborts on a panic;
    `models.rs`: tiny, base, small, medium, large-v3-turbo; a range request continues an
    interrupted download; a model only gets its
    name once its SHA-256 matches), reads free memory from `/proc/meminfo` and runs on the fast
    cores only (`device.rs`, at most four on a phone). It loads the model for the first message
    and lets go of it a minute after the last (`whisper.rs`), with flash attention and greedy
    decoding; nothing runs in the background. The memory each model needs (`ram_bytes`) was
    measured as the peak resident set while transcribing German speech. On Android whisper.cpp
    is built with `GGML_CPU_ARM_ARCH=armv8.2-a+dotprod+fp16`; `device.rs` refuses older cores
    instead of letting them crash. whisper-rs links the NDK's `libc++_shared.so`, which no other
    part of the app ships; the plugin's `android/build.gradle.kts` copies it from the NDK into
    the APK. `scripts/zobel/android-build.sh` sets what the C++ build needs (`CMAKE_ANDROID_NDK`,
    the ABI and API level, prebuilt bindings), so the build needs `cmake` on the `PATH`.
    The desktop app (Electron) runs the same Rust: `crates/zobel-ai-node` is a napi module that
    compiles the plugin's `device.rs`, `error.rs`, `models.rs` and `whisper.rs` as they are
    (`#[path]`), loaded by `electron/src/zobel-ai.ts` in the main process (models under the
    app's data folder, `whisper-models`) and handed to the page as `sableElectron.zobelAi`
    (`electron/src/zobel-ai-preload.ts`) when it loaded (`--zobel-whisper`). Electron's IPC
    cannot stream, so `native.ts` asks for the progress of a download or transcription every
    400 ms. `scripts/zobel/desktop-build.mjs` builds it after Sable's own module with
    `GGML_NATIVE=OFF` (a release runner's newer instructions would crash other machines),
    AVX2/FMA/F16C on x86 and ARMv8.2 on ARM except Macs, and without OpenMP (no libgomp in an
    AppImage); `device.rs` turns older processors away with a message. Windows for ARM goes
    without it for now (`whisperBuilt()`): ggml refuses Microsoft's compiler on ARM and wants
    clang-cl, which Sable's build does not set up. On macOS and Windows the
    free memory is unknown, so the settings show no memory warning there.
  - **System** (`android/…/ZobelAiPlugin.kt`), Android 13 and later: Android's on-device
    `SpeechRecognizer`, handed the PCM through a pipe (`EXTRA_AUDIO_SOURCE`) in one segmented
    session, with `checkRecognitionSupport` for the installed languages and
    `triggerModelDownload` to install one. The recognizer insists on the microphone
    permission even for audio it is handed, so the first transcription asks for it. ML Kit's
    GenAI speech recognition would be the other choice, but its current version is built with
    Kotlin 2.4, which Sable's Android build (Kotlin 2.2) cannot read, and the version before
    only takes audio in real time.

  "Transcribe automatically" (`autoTranscribe` in the same settings: off, other people's, all)
  starts a voice message's transcription once it is drawn (`transcribesByItself`), once per
  message and session (`claimAutomatic`), so a cancelled or failed one waits for a tap; whether
  it is the reader's own comes from `MessageBody.svelte`. It goes through the same queue as a
  tap, one at a time.

  Tests: `src/lib/zobel/ai/*.test.ts`, `src/lib/zobel/ai/audio.browser.test.ts`, the Rust unit
  tests of the plugin and `tests/e2e/zobel-voice-transcript.spec.ts`. With
  `ZOBEL_E2E_STT_URL` pointing at a real OpenAI-compatible server and `ZOBEL_E2E_VOICE` at a
  recording, that test sends the recording there and prints the transcript. The plugin only
  builds for the host where Tauri does (GTK on Linux); its Android build can be checked with
  `cargo clippy -p tauri-plugin-zobel-ai --target aarch64-linux-android` and the environment of
  `scripts/zobel/android-build.sh`.

- **Bot management.** Settings → Bots, and the page `/bots` (which the phone's bottom bar can
  offer), list the bridge bots of the account and give each a page that does by buttons what
  its commands do. Bridges publish no structured commands (mautrix's bridges do not send MSC4391
  descriptions), so everything goes through their text commands and replies:
  - `src/lib/zobel/bots/discovery.ts` finds the bots: `bridgebot` in the `m.bridge` state of a
    few bridged chats of each network, the other side of direct chats with a known bridge's bot
    (`catalog.ts`: mautrix's bridges by network and default bot name, with their kind and default
    prefix), and bots added by hand (`bots.svelte.ts`, on this device).
  - `conversation.svelte.ts` talks to one: the direct chat with it (made unencrypted when there
    is none, as many self-hosted bridges cannot read encrypted messages), Sable's `RoomTimeline`
    for its replies, commands one after another, each resolved with the bot's next message.
    mautrix takes commands without a prefix only in the "management room"; opening a bot asks
    `help` without and then with the bridge's default prefix and keeps what was answered.
  - `replies.ts` reads the replies: `help` (sections, commands, arguments lines such as
    `<_login ID_> [--flag]` turned into form fields), `list-logins` of the `bridgev2` bridges,
    `ping` of mautrix-discord and the older ones, login flows and mautrix-discord's
    `guilds status`, and builds the commands, among them `guildModeCommands` from one bridging
    mode of a Discord server to another.
  - The pages are in `src/lib/features/zobel/bots/` (they use Sable's `FormattedBody` and
    `MediaImage`, which `src/lib/zobel` may not import): the account (log in, where QR codes and
    the bot's questions appear in the conversation and are answered there, log out), Discord's
    servers with a mode each, every command of `help` as a form, and the conversation.

  Tests: `src/lib/zobel/bots/replies.test.ts` and `tests/e2e/zobel-bots.spec.ts`, which answers
  as mautrix-discord does from a test account.

- **The bottom bar.** Settings → Sidebar → "Bottom bar" (`BottomBarSettings.svelte`) chooses the
  pages of the phone's bottom bar between the chats and the account, and their order: jump to
  room, inbox, bookmarks, bots. Kept in `bottomBarTabs` as a comma-separated list, as Sable's
  list settings only hold the composer's buttons; without it the bar is Sable's. Test:
  `tests/e2e/zobel-bots.spec.ts`.

## End-to-end tests without Docker

Sable's end-to-end tests start their homeserver in a Docker container.
`tests/e2e/playwright.zobel-local.config.ts` runs them where there is no Docker, against a
homeserver that is already running:

```sh
pnpm wasm:dev   # once, and again after Sable's Rust code changed
pnpm exec playwright test -c tests/e2e/playwright.zobel-local.config.ts zobel-seen
```

The homeserver is a [Continuwuity](https://forgejo.ellis.link/continuwuation/continuwuity)
binary set up as `tests/e2e/fixtures/continuwuity.ts` sets up its container: server name
`test.local`, registration token `sable-e2e`, listening on http://127.0.0.1:18008 (or wherever
`ZOBEL_E2E_HOMESERVER` points). So far only the `zobel-*` tests have
been run this way.

## Releases

Zobel has its own version numbers (`0.1.0`, `0.2.0`, …), independent of Sable's, and tags
them `zobel-v<version>`. Sable's own tags (`v26.11.2` …) come along with the merges and mean
nothing for Zobel.

### Writing down a change

Every change people will notice gets a change file in `zobel/changes`, committed with the
change itself. The format is that of Sable's change sets:

```md
---
default: minor
---

Chats can be marked as read by hand with a "Seen" button.
```

`default` is `major` (breaking), `minor` (feature), `patch` (fix), `security`, `docs` or
`note`. Write for people who use the app, not for developers. Sable's changes need nothing
from Zobel: the release takes them from Sable's `CHANGELOG.md` and `.changeset`.

### Making a release

In GitHub, open **Actions → Release → Run workflow** on `main`. To publish, leave
`test_target` at `full` and `dry_run` unchecked. With **bump** at `auto` the version follows
the change files. A `major` file makes the next major version, a `minor` file the next minor
version, anything else a patch. **version** sets it exactly instead.

For a test, pick a single `test_target` or check `dry_run` for a full rehearsal. Single targets
always skip tagging, GitHub Releases, Firebase and Docker, even with `dry_run` unchecked.
Every run checks the release scripts and prepares the notes.

| Test target                                                                              | What runs after preparation                           | Actions artifact to download |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------- |
| `notes`                                                                                  | Nothing else                                          | `release-notes`              |
| `web`                                                                                    | Web build                                             | `web`                        |
| `android-arm64` or `android-x86_64`                                                      | One APK with its own frontend                         | `android-<arch>`             |
| `linux-x64`, `linux-arm64`, `windows-x64`, `windows-arm64`, `macos-x64` or `macos-arm64` | Web build and one desktop package                     | `desktop-<target>`           |
| `full` with `dry_run` checked                                                            | Web, both APKs, all six desktop packages and assembly | `release-files`              |

For example, to test only the app for an Apple silicon Mac from the command line, run
`gh workflow run zobel-release.yml -R lukreaner/zobel --ref main -f test_target=macos-arm64`.

Actions keeps build artifacts for seven days, including dry runs. Retry failed jobs
that need those files within that window. Downloads attached to published GitHub
releases remain available after the Actions artifacts expire.

Desktop builds cache Cargo dependencies separately for each platform and architecture.
Cargo still checks the native modules on every build. [The core](../crates/sable-core/build.rs)
embeds the app version in its user agent, so even a frontend-only release can require a new
native binary.

The full [release workflow](../.github/workflows/zobel-release.yml):

1. works out the version and the notes with
   [`scripts/zobel/release.mjs`](../scripts/zobel/release.mjs). The notes list Zobel's change
   files, the Sable releases merged since the last Zobel release, and Sable's change sets that
   are merged but not yet in a Sable release. The same goes into `changelog.json`, the
   changelog the app shows, with this release as its newest;
2. builds the Android app for 64-bit ARM (phones) and x86_64 (emulators, Chromebooks, Waydroid)
   with that `changelog.json` in place of `zobel/changelog.json`, signs both, and checks they
   are called Zobel and have Zobel's application ID;
3. moves the change files into [`zobel/CHANGELOG.md`](../zobel/CHANGELOG.md), writes
   [`zobel/changelog.json`](../zobel/changelog.json), commits both onto the built commit, tags
   it and merges it into `main`;
4. builds the web app once with the same `changelog.json`, and the desktop app on six runners
   (Linux, Windows and macOS, each for x64 and arm64), and checks their names, versions and
   update feeds (see [The desktop app as Zobel](#the-desktop-app-as-zobel)). The desktop jobs
   start with the web job: they compile the native modules first
   (`desktop-build.mjs --stage native`), then wait for the web app and only pack it
   (`--stage package`), so the long Rust build does not wait for the web app. The `assemble`
   job checks that every file is there and merges the two Windows feeds into one `latest.yml`.
   The Apple silicon DMG is built on an Intel Mac: GitHub gives no Apple silicon runner to this
   repository ("not acquired by Runner … even after multiple attempts", or cancelled after 15
   minutes when tried again in December 2026), and the Intel app runs there only through
   Rosetta, many times slower (0.18.0 had no other). The job puts `scripts/zobel/cross-cargo.sh`
   in place of cargo, which builds the native core for `aarch64-apple-darwin` where Sable's
   `electron/build.mjs` expects it, and checks with `lipo` that the app's cores are arm64; the
   core's shutdown test cannot run there. A missing DMG fails the release like any other file;
5. publishes the GitHub release with the notes, `latest.json` and these files:

   | File                                              | For                                                       |
   | ------------------------------------------------- | --------------------------------------------------------- |
   | `zobel-<v>-android-arm64.apk`                     | Android phones and tablets                                |
   | `zobel-<v>-android-x86_64.apk`                    | Android on x86_64 (emulator, Chromebook)                  |
   | `zobel-<v>-x86_64.AppImage`, `-arm64.AppImage`    | Linux; feeds `latest-linux.yml`, `latest-linux-arm64.yml` |
   | `zobel-<v>-x64.exe`, `-arm64.exe` (+ `.blockmap`) | Windows installer; feed `latest.yml`                      |
   | `zobel-<v>-x64.dmg`, `-arm64.dmg`                 | macOS (Intel, Apple silicon)                              |

   The app's update check in Settings → About reads `latest.json` from the latest release, the
   desktop app its feed;

6. uploads the arm64 APK to Firebase App Distribution with the notes as plain text.

If the Firebase upload fails, the GitHub release is already out: fix the cause and use
**Re-run failed jobs**, which only repeats the upload.

To try the notes locally: `node scripts/zobel/release.mjs prepare --out /tmp/release`.
Its tests run with `node --test scripts/zobel/*.test.mjs`.

### The Android app as Zobel

Sable's Android project is built unchanged, except that
[`scripts/zobel/android/zobel.init.gradle`](../scripts/zobel/android/zobel.init.gradle) sets
the application ID `io.github.lukreaner.zobel`, the name "Zobel" and Zobel's icon while Gradle
runs.
[`scripts/zobel/android-build.sh`](../scripts/zobel/android-build.sh) installs that script
for one build and otherwise runs `pnpm android:build` with the same arguments. Kotlin
package, JNI names and Tauri's identifier stay `moe.sable.client`: Android installs by the
application ID alone, and renaming the rest would touch files Sable edits constantly.

It is Sable's FOSS build: no Firebase Cloud Messaging inside the app, push through
UnifiedPush as in Sable's FOSS APK. Firebase is only used to hand the APK to testers.

Still Sable's: the link schemes `moe.sable.next`, `sable` and `matrix`. With
both apps installed, Android asks which one opens such a link.

### The desktop app as Zobel

Sable's desktop app is Electron. [`scripts/zobel/desktop-build.mjs`](../scripts/zobel/desktop-build.mjs)
builds it with Sable's own `electron/build.mjs` and electron-builder, but with
[`zobel/desktop/electron-builder.yml`](../zobel/desktop/electron-builder.yml) on top of
Sable's configuration: the name Zobel, the identifier `io.github.lukreaner.zobel` (the Android
app's), Zobel's icon in the launcher, the tray and the Windows installer, Zobel's name in the
macOS permission prompts, and one package per system: the AppImage on Linux, the NSIS installer
on Windows and a DMG on macOS. Its data lives apart from an installed Sable's (on Linux in
`~/.local/share/io.github.lukreaner.zobel` and `~/.config/io.github.lukreaner.zobel.electron`).
The icons in `zobel/desktop` come from `scripts/zobel/app-icons.mjs`.

The native core is Rust compiled for the machine that builds it, so the workflow builds each
system and architecture on a runner of its own (`ubuntu-24.04`, `ubuntu-24.04-arm`,
`windows-latest`, `windows-11-arm`, `macos-26-intel`, `macos-15`), as Sable's own GitHub
workflow does.

The AppImage and the Windows app update themselves with Sable's updater (electron-updater): they
read `latest-linux.yml`, `latest-linux-arm64.yml` or `latest.yml` from
`https://github.com/lukreaner/zobel/releases/latest/download/`, set in `electron/src/updater.ts`
and in the package's `app-update.yml`. Windows has one feed for both architectures; the updater
takes the installer with its architecture in the name. Sable picks a stable or nightly feed by
the version it was built as; Zobel has one feed, `latest`, for both. The feeds need the
repository to stay public.

**macOS without updates.** Zobel has no Apple developer certificate, so the Mac app is only
signed ad hoc (Sable's `electron/after-pack.mjs` does that when no identity is set). macOS
installs an update only when it is signed by the same developer as the running app, so the
build sets `autoUpdate: false` and the app installs no updates itself; a new version is installed
by downloading the new DMG. It does tell of one (`src/lib/zobel/mac-update.ts`): Sable's check for
packages that update elsewhere reads the version from the release's `latest-linux.yml`, and on a
Mac the note in the sidebar and in Settings → About offers the disk image for this Mac, the one
for Apple silicon also when the Intel app runs there through Rosetta. Because the app is not notarised, macOS refuses to open
it the first time: open it with right-click → **Open**, or allow it under **System Settings →
Privacy & Security → Open Anyway**; if macOS calls it damaged, run
`xattr -dr com.apple.quarantine /Applications/Zobel.app` once.

**The Intel app on Apple silicon.** It runs through Rosetta, which also has to translate the
WebAssembly core, and is many times slower (a report from 0.18.0 had frames of seconds). Electron
tells (`app.runningUnderARM64Translation`); the app then shows a note once per start with a link
to the releases (`src/lib/zobel/rosetta.ts`), and "Measure motion" records `rosetta`. Test:
`src/lib/zobel/rosetta.test.ts`.

**Windows without a certificate.** The installer is not signed either, so SmartScreen warns
before the first install (**More info → Run anyway**). Updates install without asking again.

Locally, after `pnpm build`: `node scripts/zobel/desktop-build.mjs --version 0.0.1 [--arch arm64]`
on the system to build for. That needs what Sable's Electron build needs (Rust, and on Linux
libclang and the headers of libpipewire; on Windows Strawberry Perl for OpenSSL) and writes the
package to `electron/release`.

To install it on Linux, download the AppImage once from the latest release, make it executable
and start it, or add it with [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever) for a
menu entry. Updates then arrive through Settings → About. The Flatpak, deb and rpm packages and
Sable's AUR package are still Sable.

### The iOS app as Zobel (paused)

**Not part of the release for now** (paused on 1 December 2026): the release workflow has no iOS
job. The script and the icons stay for when it is taken up again; the last try failed because
Xcode still asked for a development team (see below). To try it, add a job like Sable's (job
`ios` in `.forgejo/workflows/tauri-build.yml`: web app, `rm -rf dist/_app/immutable/workers`,
Rust target `aarch64-apple-ios`, CocoaPods) that runs the script on a Mac runner.

[`scripts/zobel/ios-build.mjs`](../scripts/zobel/ios-build.mjs) builds Sable's iOS project
(`src-tauri/ios-project.yml`, an app with notification, share and screen broadcast extensions)
on a Mac runner with Zobel's name, the identifier `io.github.lukreaner.zobel` and Zobel's icon:
it merges them over Sable's configuration with `--config`, writes a copy of the project
template with Zobel's name in the permission prompts, runs `tauri ios init`, puts
`zobel/ios/AppIcon` into the app's icon set and builds. One app serves iPhone and iPad.

Zobel has no Apple developer account, so the app is **unsigned**: the copy of the template switches
signing off for every target (`CODE_SIGNING_ALLOWED: NO` in the setting group `app`; Sable's
template then signs the extensions ad hoc with their entitlements), Xcode archives the app, and packs the archive's
app into `zobel-<version>-ios-unsigned.ipa` (exporting an IPA the usual way needs a signature).
iPhones only run signed apps, so it is installed with a sideloading tool that signs it with the
user's own Apple ID: [AltStore](https://altstore.io) or [SideStore](https://sidestore.io)
(which also refresh the signature every 7 days, the limit for a free Apple ID) or
[Sideloadly](https://sideloadly.io). With a free Apple ID the extensions' app groups and push
notifications may not work, as Apple only grants those to paid accounts. TestFlight and the App
Store need a paid Apple developer account (99 USD a year); Sable's own workflow shows the
signing steps that would then be added (`.forgejo/workflows/tauri-build.yml`, job `ios`).

### What the workflow needs

Set these under **Settings → Secrets and variables → Actions** in the GitHub repository.

| Name                       | Kind     | What                                                                       |
| -------------------------- | -------- | -------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`  | secret   | The signing keystore, base64-encoded                                       |
| `ANDROID_KEY_ALIAS`        | secret   | The key's alias in it                                                      |
| `ANDROID_KEY_PASSWORD`     | secret   | Password of keystore and key (the same)                                    |
| `FIREBASE_SERVICE_ACCOUNT` | secret   | JSON key of a Google service account allowed to upload to App Distribution |
| `FIREBASE_ANDROID_APP_ID`  | variable | The Firebase app ID, `1:<number>:android:<hex>`                            |
| `FIREBASE_TESTER_GROUPS`   | variable | Optional: aliases of tester groups that get each release, comma-separated  |

**Signing key.** Android only installs an update signed with the same key as the installed
app. Losing the keystore or its password means everyone has to uninstall Zobel (and lose its
local data) to get the next version, so keep a copy outside GitHub. To make one:

```sh
keytool -genkeypair -v -keystore zobel-release.jks -alias zobel -keyalg RSA -keysize 4096 \
  -validity 36500 -dname "CN=Zobel"
base64 -w0 zobel-release.jks | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEY_ALIAS --body zobel
gh secret set ANDROID_KEY_PASSWORD   # asks for the password given to keytool
```

**Firebase.**

1. In the [Firebase console](https://console.firebase.google.com), create a project (or use
   one) and add an Android app with the package name `io.github.lukreaner.zobel`. Skip the
   download of `google-services.json`: Zobel does not use it.
2. Under **Release & Monitor → App Distribution**, click **Get started**. Under
   **Testers & Groups**, add a group (e.g. `testers`) with the testers' email addresses.
3. Under **Project settings → General**, copy the app's **App ID** into the variable
   `FIREBASE_ANDROID_APP_ID`, and the group's alias into `FIREBASE_TESTER_GROUPS`.
4. In the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts)
   for the same project, create a service account with the role **Firebase App Distribution
   Admin**, create a JSON key for it and paste the whole file into the secret
   `FIREBASE_SERVICE_ACCOUNT`.

Testers get an email for each release and install it through the App Tester app or the link
in the email.

## What is still Sable

- **Services.** `static/config.json` is unchanged: push notifications, link previews, the
  GIF proxy, the theme catalogue and supporter badges are Sable's.
- **Native app configuration.** The app names, identifiers and packaging in Sable's files are
  untouched, so a native build made from this repository with Sable's commands is still
  "Sable". The Android app is built as Zobel only through `scripts/zobel/android-build.sh` (see
  [Releases](#the-android-app-as-zobel)), the desktop apps only through
  `scripts/zobel/desktop-build.mjs` ([The desktop app as Zobel](#the-desktop-app-as-zobel));
  `pnpm android:build`, `pnpm --dir electron package` and `pnpm tauri ios build` alone still
  build Sable. Zobel publishes no iOS app yet. Only the
  desktop app's update feed is Zobel's in every build. The URL schemes are Sable's everywhere.
- **Internal names.** Crates (`sable-*`), the package name, CSS and storage keys keep their
  names. Renaming them would conflict with nearly every Sable update.

## The design editor

Settings → Appearance → Themes → Design editor (`src/lib/zobel/designer/`). A design is a few
base colours (accent, background, text), a roundness and any value set by hand
(`design.ts`). `derived()` works out every shade of Sable's palette from the base colours with
`color-mix()`, only for the families whose base differs from Sable's, so a new design looks like
Sable until something changes. `compileDesign()` turns it into an ordinary Sable theme: a
`@sable-theme` header (name, kind, `tags: zobel`, and the design itself as `zobel-design:`
base64url JSON) and the variables on `:root`, `:root.light`, `:root.dark` and
`:root:not(.light)`, as specific as Sable's own palettes and later on the page. It is saved with
Sable's `installCustomTheme` (`designs.svelte.ts`), so it shows among the themes, sits in the
light or dark slot, syncs and exports like any other, and `designOfTheme()` opens it again, also
after an export and import of the `.sable.css` file.

What can be set is listed in `options.ts`: practically every variable of Sable's design (all
colour families and their states, name colours, links, media and overlays, shadows, every step
of the corner, line, spacing, size, font size, weight and opacity scales, layout widths) and
Zobel's own (`--zobel-bubble-own`, `-own-text`, `-other`, `-other-text`,
`--zobel-bubble-radius`, `--zobel-list-avatar`), over 200 in all; `options.test.ts` checks each
is used by a stylesheet and named in both languages. Left out are what the system sets (safe
areas, the keyboard), the order of layers and motion, so that "Reduce motion" keeps working.
Font sizes are written as `calc(<n>rem * var(--text-scale))`, so the text size of the
accessibility settings still applies. Variables of one's own and CSS of one's own (`css`, after
the variables) cover whatever no option reaches. `PALETTES` are starting points of kind and base
colours. Sections draw their controls only while open.
The bubble variables are read by `messenger-look.css` and, for Sable's
look, `sable-fixes.css`, with Sable's colours as fallback. The editor is a page of its own
(`/design`, `DesignEditorPage.svelte`, moved to the end of `<body>` so the phone's sliding drawer
cannot shift it). Its picture of the app carries the draft's variables itself
(`previewValues`, every shade worked out); "Show it on the whole app" also hands the draft to
Sable's `previewTheme`. Inside Sable's settings the editor once changed the whole app as it
opened (wide text in Android's WebView) and its `scrollIntoView` pushed the settings aside.
`resolve.ts` reads the values off the picture for the controls. Covered by `design.test.ts` and `tests/e2e/zobel-design-editor.spec.ts`.
