import { expect, test } from 'vitest';

import type { ElectronBridge } from '#lib/platform/electron.js';

import { macDownloadUrl, macPackage } from './mac-update.js';

function mac(fields: Partial<ElectronBridge>): ElectronBridge {
  return { platform: 'darwin', ...fields } as ElectronBridge;
}

const DOWNLOADS = 'https://github.com/lukreaner/zobel/releases/download/zobel-v0.22.0';

test('only the Mac app offers a download', () => {
  expect(macPackage(mac({}))).toBe(true);
  expect(macPackage({ platform: 'linux' } as ElectronBridge)).toBe(false);
  expect(macPackage(undefined)).toBe(false);
  expect(macDownloadUrl('0.22.0', { platform: 'win32' } as ElectronBridge)).toBeNull();
});

test('the disk image fits the Mac', () => {
  expect(macDownloadUrl('0.22.0', mac({ zobelArch: 'arm64' }))).toBe(
    `${DOWNLOADS}/zobel-0.22.0-arm64.dmg`
  );
  expect(macDownloadUrl('0.22.0', mac({ zobelArch: 'x64' }))).toBe(
    `${DOWNLOADS}/zobel-0.22.0-x64.dmg`
  );
});

test('the app for Intel running on Apple silicon is offered the one for Apple silicon', () => {
  expect(macDownloadUrl('0.22.0', mac({ zobelArch: 'x64', zobelRosetta: true }))).toBe(
    `${DOWNLOADS}/zobel-0.22.0-arm64.dmg`
  );
});

test('a version that is no release gets no link', () => {
  expect(macDownloadUrl('dev', mac({ zobelArch: 'arm64' }))).toBeNull();
});
