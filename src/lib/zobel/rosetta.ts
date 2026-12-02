/**
 * Zobel: a note when the desktop app for Intel Macs runs on a Mac with Apple silicon.
 *
 * macOS runs it there through Rosetta, which translates every instruction, and Zobel's core is
 * WebAssembly that has to be translated as well: the app works, but everything takes many times
 * as long. Electron knows (`app.runningUnderARM64Translation`); `electron/src/main.ts` passes it
 * on as `--zobel-rosetta` and the preload as `sableElectron.zobelRosetta`. Once per start a note
 * says so and links to the releases, where the DMG for Apple silicon is the one named `arm64`.
 */
import { i18n } from '#lib/i18n.js';
import { electronBridge, type ElectronBridge } from '#lib/platform/electron.js';
import { openAppLink } from '#lib/platform/external-links.js';
import { toasts } from '#lib/ui/toasts.svelte.js';

export const RELEASES_URL = 'https://github.com/lukreaner/zobel/releases/latest';

/** Whether this is the Intel app on Apple silicon. */
export function runsUnderRosetta(bridge: ElectronBridge | undefined = electronBridge()): boolean {
  return bridge?.zobelRosetta === true;
}

let warned = false;

/** Shows the note once per start, and keeps it until it is closed or its link is followed. */
export function warnAboutRosetta(bridge: ElectronBridge | undefined = electronBridge()): void {
  if (warned || !runsUnderRosetta(bridge)) return;
  warned = true;
  const id = toasts.undoable(i18n.t('zobel.rosetta'), {
    label: i18n.t('zobel.rosettaDownload'),
    onUndo: () => void openAppLink(RELEASES_URL),
  });
  toasts.hold(id);
}

/** For tests: lets the note show again. */
export function resetRosettaWarning(): void {
  warned = false;
}
