// Run with: node --test scripts/zobel/*.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { IDENTIFIER } from './desktop-build.mjs';
import { UNSIGNED_XCCONFIG, zobelIosConfig, zobelIosTemplate } from './ios-build.mjs';

const root = resolve(import.meta.dirname, '../..');

test("the iOS app asks for permissions in Zobel's name", () => {
  const sable = readFileSync(join(root, 'src-tauri/ios-project.yml'), 'utf8');
  const zobel = zobelIosTemplate(sable);
  assert.doesNotMatch(zobel, /UsageDescription: Sable /);
  assert.doesNotMatch(zobel, /CFBundleDisplayName: Sable$/m);
  assert.match(zobel, /NSCameraUsageDescription: Zobel uses your camera/);
  // Only what the user reads changes: targets, groups and paths keep Sable's names.
  assert.equal(zobel.split('\n').length, sable.split('\n').length, 'the template keeps its lines');
  assert.match(zobel, /SableNotificationService:/);
});

test('a change to the template stops the build', () => {
  assert.throws(() => zobelIosTemplate('name: x\n'), /Sable changed its iOS project/);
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
  assert.match(UNSIGNED_XCCONFIG, /^CODE_SIGNING_ALLOWED = NO$/m);
  assert.match(UNSIGNED_XCCONFIG, /^DEVELOPMENT_TEAM =$/m);
});

test('Zobel has an icon for each of the iOS icon files Sable has', () => {
  const zobel = readdirSync(join(root, 'zobel/ios/AppIcon')).sort();
  const sable = readdirSync(join(root, 'src-tauri/icons/ios'))
    .filter((name) => name.startsWith('AppIcon-'))
    .sort();
  assert.deepEqual(zobel, sable);
});
