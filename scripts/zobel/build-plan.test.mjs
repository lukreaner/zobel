import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildPlan } from './build-plan.mjs';

const full = buildPlan('full');

test('a full build keeps every installer, including Apple silicon on Intel', () => {
  assert.equal(full.web, true);
  assert.deepEqual(
    full.android.map((job) => job.target),
    ['aarch64', 'x86_64']
  );
  assert.deepEqual(
    full.desktop.map((job) => job.id),
    ['linux-x64', 'linux-arm64', 'windows-x64', 'windows-arm64', 'macos-x64', 'macos-arm64']
  );
  assert.equal(full.desktop.find((job) => job.id === 'macos-arm64').cross, 'aarch64-apple-darwin');
});

test('previewing notes or the web app never starts native jobs', () => {
  assert.deepEqual(buildPlan('notes'), { android: [], desktop: [], web: false });
  assert.deepEqual(buildPlan('web'), { android: [], desktop: [], web: true });
});

test('each test uses the same runner and build settings as its release job', () => {
  for (const apk of full.android) {
    assert.deepEqual(buildPlan(`android-${apk.name}`), { android: [apk], desktop: [], web: false });
  }
  for (const app of full.desktop) {
    assert.deepEqual(buildPlan(app.id), { android: [], desktop: [app], web: true });
  }
});

test('missing or unknown targets cannot fall back to a release', () => {
  for (const target of [undefined, '', 'android', 'macos', 'FULL', 'bogus']) {
    assert.throws(() => buildPlan(target), /Unknown test target/);
  }
});

test('the dispatch menu matches the plan and publishing requires a full non-test run', () => {
  // The prepare job runs these tests before installing dependencies.
  const workflow = readFileSync(
    new URL('../../.github/workflows/zobel-release.yml', import.meta.url),
    'utf8'
  );
  const menu = workflow.split('      test_target:')[1].split('      dry_run:')[0];
  const options = Array.from(menu.matchAll(/^          - (\S+)$/gm), (match) => match[1]);
  assert.deepEqual(options, [
    'full',
    'notes',
    'web',
    ...full.android.map((job) => `android-${job.name}`),
    ...full.desktop.map((job) => job.id),
  ]);
  const publish = workflow.split('\n  publish:\n')[1].split('    runs-on:')[0];
  assert.match(
    publish,
    /needs\.assemble\.result == 'success' && .*inputs\.test_target == 'full' && !inputs\.dry_run/
  );
});
