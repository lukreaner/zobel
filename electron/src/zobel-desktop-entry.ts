/**
 * Zobel: gives the Linux AppImage its name and icon on the desktop.
 *
 * A Wayland desktop finds a window's icon through the desktop entry named like the window's
 * app id, which is the app's `desktopName` (`io.github.lukreaner.zobel`). An AppImage started as
 * it was downloaded has no such entry, so the window showed the desktop's stand-in (on KDE a
 * yellow "W"). On every start this writes one under `~/.local/share/applications`, pointing at
 * where the AppImage now is, with a copy of the icon. It is hidden from menus (`NoDisplay`), so
 * an AppImage that a tool such as Gear Lever has already added to the menu is not listed twice.
 * An entry of that name that Zobel did not write is left alone.
 */
import { app } from 'electron';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { desktopExec } from './linux-schemes';

/** Marks an entry as Zobel's own, which it may write again. */
export const ZOBEL_ENTRY_MARK = 'X-Zobel-Entry=true';

export interface DesktopEntryPlan {
  /** `~/.local/share` or `$XDG_DATA_HOME`. */
  dataHome: string;
  /** The app id, which is the desktop entry's name without `.desktop`. */
  appId: string;
  /** The PNG to show as the icon. */
  iconSource: string;
}

/** Where the entry and the icon go. */
export function entryPaths(plan: DesktopEntryPlan): { entry: string; icon: string } {
  return {
    entry: join(plan.dataHome, 'applications', `${plan.appId}.desktop`),
    icon: join(plan.dataHome, 'icons', 'hicolor', '512x512', 'apps', `${plan.appId}.png`),
  };
}

/** The entry's text. */
export function desktopEntry(name: string, exec: string, icon: string): string {
  return [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${name}`,
    `Exec=${exec} %U`,
    `Icon=${icon}`,
    `StartupWMClass=${name}`,
    'Terminal=false',
    'Categories=Network;InstantMessaging;Chat;',
    'NoDisplay=true',
    ZOBEL_ENTRY_MARK,
    '',
  ].join('\n');
}

/** Writes the entry and the icon if they are missing or out of date. True if it wrote anything. */
export async function installDesktopEntry(plan: DesktopEntryPlan): Promise<boolean> {
  const paths = entryPaths(plan);
  const current = await readFile(paths.entry, 'utf8').catch(() => null);
  if (current !== null && !current.includes(ZOBEL_ENTRY_MARK)) return false;
  const entry = desktopEntry(app.getName(), desktopExec(plan.appId), paths.icon);
  if (current === entry) {
    // A self-update often replaces the AppImage at the very same path.
    const installed = await readFile(paths.icon).catch(() => null);
    if (installed?.equals(await readFile(plan.iconSource))) return false;
  }
  await mkdir(dirname(paths.icon), { recursive: true });
  await copyFile(plan.iconSource, paths.icon);
  await mkdir(dirname(paths.entry), { recursive: true });
  await writeFile(paths.entry, entry);
  // Not needed by every desktop, and missing on some: what is written is enough without it.
  execFile('update-desktop-database', [dirname(paths.entry)], () => {});
  return true;
}

/** The app id from the packaged app's `desktopName`. */
export async function appIdOf(appPath: string): Promise<string | null> {
  try {
    const manifest = JSON.parse(await readFile(join(appPath, 'package.json'), 'utf8')) as {
      desktopName?: unknown;
    };
    return typeof manifest.desktopName === 'string'
      ? manifest.desktopName.replace(/\.desktop$/, '')
      : null;
  } catch {
    return null;
  }
}

/** For `main.ts`: only for an AppImage, and never stops the app from starting. */
export async function giveAppImageItsIcon(dataHome: string, iconSource: string): Promise<void> {
  if (!process.env.APPIMAGE) return;
  await appIdOf(app.getAppPath())
    .then((appId) => (appId ? installDesktopEntry({ dataHome, appId, iconSource }) : false))
    .catch((error: unknown) => {
      console.warn('[zobel] the desktop entry could not be written', error);
    });
}
