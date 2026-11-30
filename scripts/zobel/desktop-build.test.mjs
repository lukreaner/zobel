// Run with: node --test scripts/zobel/*.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { IDENTIFIER, TRAY_ICON, zobelExtraResources } from './desktop-build.mjs';

const root = resolve(import.meta.dirname, '../..');

test("only the tray icon of Sable's extra resources changes", () => {
  const sable = {
    extraResources: [
      { from: '../dist', to: 'dist', filter: ['**/*'] },
      { from: '../src-tauri/icons/icon.png', to: 'sable-tray.png' },
      { from: '../src-tauri/icons/icon.ico', to: 'sable-tray.ico' },
    ],
  };
  assert.deepEqual(zobelExtraResources(sable), [
    { from: '../dist', to: 'dist', filter: ['**/*'] },
    { from: TRAY_ICON, to: 'sable-tray.png' },
    { from: '../src-tauri/icons/icon.ico', to: 'sable-tray.ico' },
  ]);
});

test('a change to how Sable ships the tray icon stops the build', () => {
  assert.throws(() => zobelExtraResources({ extraResources: [{ from: 'x', to: 'dist' }] }), {
    message: /sable-tray\.png/,
  });
});

test("Sable's configuration still ships the tray icon this way", () => {
  const config = readFileSync(join(root, 'electron/electron-builder.yml'), 'utf8');
  assert.equal(config.match(/^\s+to: sable-tray\.png$/gm)?.length, 1);
});

test('the desktop app has the identifier of the Android app', () => {
  const workflow = readFileSync(join(root, '.github/workflows/zobel-release.yml'), 'utf8');
  assert.match(workflow, new RegExp(`package: name='${IDENTIFIER.replaceAll('.', '\\.')}'`));
  const config = readFileSync(join(root, 'zobel/desktop/electron-builder.yml'), 'utf8');
  assert.match(config, new RegExp(`^appId: ${IDENTIFIER.replaceAll('.', '\\.')}$`, 'm'));
});

test('the app looks for updates where the release puts them', () => {
  const config = readFileSync(join(root, 'zobel/desktop/electron-builder.yml'), 'utf8');
  const feed = /^ {2}url: (\S+)$/m.exec(config)?.[1];
  assert.equal(feed, 'https://github.com/lukreaner/zobel/releases/latest/download');
  const updater = readFileSync(join(root, 'electron/src/updater.ts'), 'utf8');
  assert.ok(updater.includes(`'${feed}/'`), 'electron/src/updater.ts reads another feed');
});
