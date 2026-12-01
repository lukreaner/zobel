// Run with: node --test scripts/zobel/*.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { builderArguments, IDENTIFIER, TRAY_ICONS, zobelExtraResources } from './desktop-build.mjs';

const root = resolve(import.meta.dirname, '../..');

test("only the tray icons of Sable's extra resources change", () => {
  const sable = {
    extraResources: [
      { from: '../dist', to: 'dist', filter: ['**/*'] },
      { from: '../src-tauri/icons/icon.png', to: 'sable-tray.png' },
      { from: '../src-tauri/icons/icon.ico', to: 'sable-tray.ico' },
    ],
  };
  assert.deepEqual(zobelExtraResources(sable), [
    { from: '../dist', to: 'dist', filter: ['**/*'] },
    { from: '../zobel/desktop/icon.png', to: 'sable-tray.png' },
    { from: '../zobel/desktop/icon.ico', to: 'sable-tray.ico' },
  ]);
  for (const icon of Object.values(TRAY_ICONS)) {
    assert.ok(existsSync(join(root, 'electron', icon)), `${icon} is missing`);
  }
});

test('a change to how Sable ships the tray icon stops the build', () => {
  assert.throws(() => zobelExtraResources({ extraResources: [{ from: 'x', to: 'dist' }] }), {
    message: /sable-tray\.png/,
  });
  assert.throws(
    () => zobelExtraResources({ extraResources: [{ from: 'x', to: 'sable-tray.png' }] }),
    { message: /sable-tray\.ico/ }
  );
});

test("Sable's configuration still ships the tray icon this way", () => {
  const config = readFileSync(join(root, 'electron/electron-builder.yml'), 'utf8');
  assert.equal(config.match(/^\s+to: sable-tray\.png$/gm)?.length, 1);
  assert.equal(config.match(/^\s+to: sable-tray\.ico$/gm)?.length, 1);
});

test('each system builds its own package, the Mac one without updates', () => {
  assert.deepEqual(builderArguments('linux', 'arm64', '1.2.0'), [
    '--linux',
    'AppImage',
    '--arm64',
    '--publish',
    'never',
    '-c.extraMetadata.version=1.2.0',
  ]);
  assert.deepEqual(builderArguments('win32', 'x64', '1.2.0').slice(0, 3), [
    '--win',
    'nsis',
    '--x64',
  ]);
  assert.deepEqual(builderArguments('darwin', 'arm64', '1.2.0'), [
    '--mac',
    'dmg',
    '--arm64',
    '--publish',
    'never',
    '-c.extraMetadata.version=1.2.0',
    '-c.extraMetadata.autoUpdate=false',
  ]);
  assert.throws(() => builderArguments('freebsd', 'x64', '1.2.0'), /freebsd/);
  assert.throws(() => builderArguments('linux', 'ia32', '1.2.0'), /ia32/);
});

test("Zobel's own packages carry Zobel's name, not Sable's", () => {
  const config = readFileSync(join(root, 'zobel/desktop/electron-builder.yml'), 'utf8');
  for (const section of ['linux', 'mac', 'win']) {
    const body = new RegExp(`^${section}:\\n((?: {2}.*\\n)+)`, 'm').exec(config)?.[1] ?? '';
    assert.match(body, /artifactName: zobel-\$\{version\}-\$\{arch\}\.\$\{ext\}/, section);
    assert.match(body, /icon: \.\.\/zobel\/desktop\/icon\./, section);
  }
  assert.doesNotMatch(config, /Sable needs/);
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
