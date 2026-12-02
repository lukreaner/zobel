/**
 * Zobel: on a Mac, where the app cannot update itself (it is only signed ad hoc, and macOS installs
 * an update only from the developer who signed the running app), Sable's note for packages that
 * update elsewhere tells of a newer release and offers its disk image to download. The version
 * comes from the release feed as for Linux packages (`electron/src/updater.ts`).
 */
import { electronBridge, type ElectronBridge } from '#lib/platform/electron.js';

const RELEASE_DOWNLOADS = 'https://github.com/lukreaner/zobel/releases/download';

/** Whether this is Zobel's Mac app, which only tells of updates. */
export function macPackage(bridge: ElectronBridge | undefined = electronBridge()): boolean {
  return bridge?.platform === 'darwin';
}

/**
 * The disk image of `version` for this Mac: for Apple silicon also when the app for Intel runs
 * there through Rosetta, which is what the download should put right.
 */
export function macDownloadUrl(
  version: string,
  bridge: ElectronBridge | undefined = electronBridge()
): string | null {
  if (!macPackage(bridge) || !/^\d+\.\d+\.\d+$/.test(version)) return null;
  const arch = bridge?.zobelRosetta === true || bridge?.zobelArch === 'arm64' ? 'arm64' : 'x64';
  return `${RELEASE_DOWNLOADS}/zobel-v${version}/zobel-${version}-${arch}.dmg`;
}
