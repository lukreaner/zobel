import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readFile: vi.fn<(path: string, encoding?: string) => Promise<string | Buffer>>(),
  mkdir: vi.fn(),
  copyFile: vi.fn(),
  writeFile: vi.fn<(path: string, data: string) => Promise<void>>(),
  execFile: vi.fn(),
}));

vi.mock('electron', () => ({
  app: { getName: () => 'Zobel', getAppPath: () => '/tmp/.mount_zobel/resources/app.asar' },
}));
vi.mock('node:fs/promises', () => mocks);
vi.mock('node:child_process', () => ({ execFile: mocks.execFile }));

import { desktopEntry, installDesktopEntry, ZOBEL_ENTRY_MARK } from './zobel-desktop-entry';

const plan = {
  dataHome: '/home/user/.local/share',
  appId: 'io.github.lukreaner.zobel',
  iconSource: '/tmp/.mount_zobel/resources/sable-tray.png',
};
const entryPath = join(plan.dataHome, 'applications', 'io.github.lukreaner.zobel.desktop');
const iconPath = join(plan.dataHome, 'icons/hicolor/512x512/apps/io.github.lukreaner.zobel.png');

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv('APPIMAGE', '/home/user/Apps/zobel-0.16.0-x86_64.AppImage');
  mocks.readFile.mockRejectedValue(new Error('missing'));
});

test('an AppImage without an entry gets a hidden one named after its app id, with its icon', async () => {
  expect(await installDesktopEntry(plan)).toBe(true);

  expect(mocks.copyFile).toHaveBeenCalledWith(plan.iconSource, iconPath);
  const [path, text] = mocks.writeFile.mock.calls[0] ?? [];
  expect(path).toBe(entryPath);
  expect(text).toContain('Name=Zobel\n');
  expect(text).toContain('Exec="/home/user/Apps/zobel-0.16.0-x86_64.AppImage" %U\n');
  expect(text).toContain(`Icon=${iconPath}\n`);
  // Not in the menu a second time beside one a tool such as Gear Lever wrote.
  expect(text).toContain('NoDisplay=true\n');
  expect(text).toContain(ZOBEL_ENTRY_MARK);
});

test('an entry that is up to date is left as it is', async () => {
  const current = desktopEntry('Zobel', '"/home/user/Apps/zobel-0.16.0-x86_64.AppImage"', iconPath);
  mocks.readFile.mockImplementation((path) =>
    Promise.resolve(path === entryPath ? current : Buffer.from('png'))
  );

  expect(await installDesktopEntry(plan)).toBe(false);
  expect(mocks.writeFile).not.toHaveBeenCalled();
});

test('an in-place update refreshes a stale icon at the same path', async () => {
  const entry = desktopEntry('Zobel', '"/home/user/Apps/zobel-0.16.0-x86_64.AppImage"', iconPath);
  mocks.readFile.mockImplementation(async (path) =>
    path === entryPath ? entry : Buffer.from(path === iconPath ? 'old' : 'wink')
  );
  expect(await installDesktopEntry(plan)).toBe(true);
  expect(mocks.copyFile).toHaveBeenCalledWith(plan.iconSource, iconPath);
});

test('a moved AppImage gets its entry pointed at the new place', async () => {
  const old = desktopEntry('Zobel', '"/home/user/Downloads/zobel.AppImage"', iconPath);
  mocks.readFile.mockImplementation((path) =>
    Promise.resolve(path === entryPath ? old : Buffer.from('png'))
  );

  expect(await installDesktopEntry(plan)).toBe(true);
  expect(mocks.writeFile.mock.calls[0]?.[1]).toContain('Apps/zobel-0.16.0-x86_64.AppImage');
});

test('an entry of that name that Zobel did not write is left alone', async () => {
  mocks.readFile.mockImplementation((path) =>
    Promise.resolve(path === entryPath ? '[Desktop Entry]\nName=Zobel\n' : Buffer.from('png'))
  );

  expect(await installDesktopEntry(plan)).toBe(false);
  expect(mocks.writeFile).not.toHaveBeenCalled();
  expect(mocks.copyFile).not.toHaveBeenCalled();
});
