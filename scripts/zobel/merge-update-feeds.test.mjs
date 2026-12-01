// Run with: node --test scripts/zobel/*.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergeUpdateFeeds } from './merge-update-feeds.mjs';

const feed = (arch, version = '1.2.0') => `version: ${version}
files:
  - url: zobel-${version}-${arch}.exe
    sha512: ${arch}sha==
    size: 100
path: zobel-${version}-${arch}.exe
sha512: ${arch}sha==
releaseDate: '2026-12-01T15:14:07.204Z'
`;

test('the Windows feed lists the installer of each architecture', () => {
  assert.equal(
    mergeUpdateFeeds([
      ['x64.yml', feed('x64')],
      ['arm64.yml', feed('arm64').replaceAll('\n', '\r\n')],
    ]),
    `version: 1.2.0
files:
  - url: zobel-1.2.0-x64.exe
    sha512: x64sha==
    size: 100
  - url: zobel-1.2.0-arm64.exe
    sha512: arm64sha==
    size: 100
path: zobel-1.2.0-x64.exe
sha512: x64sha==
releaseDate: '2026-12-01T15:14:07.204Z'
`
  );
});

test('a file listed twice stays once', () => {
  const merged = mergeUpdateFeeds([
    ['a.yml', feed('x64')],
    ['b.yml', feed('x64')],
  ]);
  assert.equal(merged, feed('x64'));
});

test('feeds of different versions are not merged', () => {
  assert.throws(
    () =>
      mergeUpdateFeeds([
        ['a.yml', feed('x64')],
        ['b.yml', feed('arm64', '1.3.0')],
      ]),
    /b\.yml is for 1\.3\.0/
  );
  assert.throws(() => mergeUpdateFeeds([['a.yml', 'version: 1.2.0\n']]), /at least two/);
  assert.throws(
    () =>
      mergeUpdateFeeds([
        ['a.yml', feed('x64')],
        ['b.yml', 'version: 1.2.0\npath: x\n'],
      ]),
    /b\.yml has no files/
  );
});
