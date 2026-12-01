// Run with: node --test scripts/zobel/*.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { IDENTIFIER } from './desktop-build.mjs';
import { zobelIosConfig, zobelIosTemplate } from './ios-build.mjs';

const root = resolve(import.meta.dirname, '../..');

test("the iOS app asks for permissions in Zobel's name", () => {
  const sable = readFileSync(join(root, 'src-tauri/ios-project.yml'), 'utf8');
  const zobel = zobelIosTemplate(sable);
  assert.doesNotMatch(zobel, /UsageDescription: Sable /);
  assert.doesNotMatch(zobel, /CFBundleDisplayName: Sable$/m);
  assert.match(zobel, /NSCameraUsageDescription: Zobel uses your camera/);
  // Only what the user reads changes (and four lines of settings are added): targets, groups and
  // paths keep Sable's names.
  assert.equal(zobel.split('\n').length, sable.split('\n').length + 4);
  assert.match(zobel, /SableNotificationService:/);
});

test('a change to the template stops the build', () => {
  assert.throws(() => zobelIosTemplate('name: x\n'), /Sable changed its iOS project/);
  assert.throws(
    () => zobelIosTemplate('settingGroups:\n  app:\n    base:\n'),
    /Sable changed its iOS project/
  );
});

test("the iOS app is Zobel's, without Sable's development team", () => {
  const config = zobelIosConfig('1.2.0', '/tmp/ios-project.yml');
  assert.equal(config.identifier, IDENTIFIER);
  assert.equal(config.productName, 'Zobel');
  assert.equal(config.version, '1.2.0');
  assert.equal(config.bundle.iOS.developmentTeam, null);
  assert.equal(config.build.beforeBuildCommand, '');
  const sableIos = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.ios.conf.json'), 'utf8'));
  assert.ok('developmentTeam' in sableIos.bundle.iOS, 'Sable no longer sets its team there');
});

test('nothing is signed', () => {
  const sable = readFileSync(join(root, 'src-tauri/ios-project.yml'), 'utf8');
  const zobel = zobelIosTemplate(sable);
  assert.match(zobel, /^ {2}app:\n {4}base:\n {6}CODE_SIGNING_ALLOWED: NO\n/m);
  // Every target takes its settings from that group.
  const targets = sable.slice(sable.indexOf('\ntargets:')).match(/^ {2}\S+:$/gm) ?? [];
  const groups = sable.match(/^ {6}groups: \[app\]$/gm) ?? [];
  assert.ok(targets.length > 0);
  assert.equal(groups.length, targets.length, 'a target without the setting group app');
  // Sable's template signs the extensions ad hoc when the build is unsigned.
  assert.match(sable, /CODE_SIGNING_ALLOWED:-YES\}" = "NO"/);
  assert.throws(() => zobelIosTemplate('targets:\n'), /setting group "app"/);
});

test('Zobel has an icon for each of the iOS icon files Sable has', () => {
  const zobel = readdirSync(join(root, 'zobel/ios/AppIcon')).sort();
  const sable = readdirSync(join(root, 'src-tauri/icons/ios'))
    .filter((name) => name.startsWith('AppIcon-'))
    .sort();
  assert.deepEqual(zobel, sable);
});
