// @vitest-environment happy-dom
import HouseIcon from 'phosphor-svelte/lib/HouseIcon';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { readText, writeText } from '#lib/platform/local-json.js';

import type { Release } from '../changelog.js';
import type { ZobelFeature } from '../features.js';
import {
  featuresSince,
  finishUpdateNotes,
  releasesSince,
  updateNotes,
  updateNotesIfDue,
} from './update-notes.svelte.js';
import { LAST_VERSION_KEY, WELCOME_KEY, WELCOME_VERSION, finishWelcome } from './welcome.svelte.js';

function feature(id: string, since: string): ZobelFeature {
  return { id, since, group: 'look', icon: HouseIcon, links: [] };
}

function release(version: string, items: string[] = [`What ${version} brought`]): Release {
  return {
    version,
    date: null,
    sable: { version: null, commit: null },
    zobel: [{ title: 'Features', items }],
    fromSable: [],
  };
}

const CHANGELOG = [release('0.22.0'), release('0.21.0'), release('0.20.0'), release('0.19.0')];
const changelog = () => Promise.resolve(CHANGELOG);
const noChangelog = () => Promise.resolve([]);

const FEATURES = [
  feature('old', '0.18.0'),
  feature('before', '0.20.0'),
  feature('fresh', '0.21.0'),
  feature('fresher', '0.21.0'),
  feature('future', '0.22.0'),
];

beforeEach(() => {
  localStorage.clear();
  writeText(WELCOME_KEY, WELCOME_VERSION);
});

afterEach(() => {
  updateNotes.open = false;
  updateNotes.features = [];
  updateNotes.releases = [];
  updateNotes.version = '';
});

const ids = (features: readonly ZobelFeature[]) => features.map((item) => item.id);

test('an update lists what came after the version before, up to this one', async () => {
  expect(ids(featuresSince('0.19.0', '0.21.0', FEATURES))).toEqual(['before', 'fresh', 'fresher']);
  expect(ids(featuresSince('0.20.0', '0.21.0', FEATURES))).toEqual(['fresh', 'fresher']);
});

test('without a version before, only what this version brought', async () => {
  expect(ids(featuresSince(null, '0.21.0', FEATURES))).toEqual(['fresh', 'fresher']);
});

test('the first start of a new version opens the notes, once', async () => {
  writeText(LAST_VERSION_KEY, '0.20.0');
  await updateNotesIfDue('0.21.0', FEATURES, noChangelog);
  expect(updateNotes.open).toBe(true);
  expect(updateNotes.version).toBe('0.21.0');
  expect(ids(updateNotes.features)).toEqual(['fresh', 'fresher']);

  finishUpdateNotes();
  expect(readText(LAST_VERSION_KEY)).toBe('0.21.0');
  await updateNotesIfDue('0.21.0', FEATURES, noChangelog);
  expect(updateNotes.open).toBe(false);
});

test('an update with nothing new opens nothing but counts as seen', async () => {
  writeText(LAST_VERSION_KEY, '0.21.0');
  await updateNotesIfDue('0.21.1', FEATURES, noChangelog);
  expect(updateNotes.open).toBe(false);
  expect(readText(LAST_VERSION_KEY)).toBe('0.21.1');
});

test('a new device gets the welcome, which counts as having seen this version', async () => {
  localStorage.clear();
  await updateNotesIfDue('0.21.0', FEATURES, noChangelog);
  expect(updateNotes.open).toBe(false);
  finishWelcome();
  // A development build has no version to remember; a release writes its own.
  await updateNotesIfDue('0.21.0', FEATURES, noChangelog);
  expect(updateNotes.open).toBe(true);
});

test('going back to an older version shows nothing', async () => {
  writeText(LAST_VERSION_KEY, '0.22.0');
  await updateNotesIfDue('0.21.0', FEATURES, noChangelog);
  expect(updateNotes.open).toBe(false);
});

test('a development build never shows the notes', async () => {
  await updateNotesIfDue(null, FEATURES, noChangelog);
  expect(updateNotes.open).toBe(false);
});

test('every update lists the changelog since the version before, even without new features', async () => {
  writeText(LAST_VERSION_KEY, '0.21.0');
  await updateNotesIfDue('0.22.0', FEATURES.slice(0, 4), changelog);
  expect(updateNotes.open).toBe(true);
  expect(updateNotes.features).toEqual([]);
  expect(updateNotes.releases.map((item) => item.version)).toEqual(['0.22.0']);
});

test('skipped versions come along', () => {
  expect(releasesSince('0.19.0', '0.22.0', CHANGELOG).map((item) => item.version)).toEqual([
    '0.22.0',
    '0.21.0',
    '0.20.0',
  ]);
  expect(releasesSince(null, '0.21.0', CHANGELOG).map((item) => item.version)).toEqual(['0.21.0']);
});

test('a release without entries opens nothing', async () => {
  writeText(LAST_VERSION_KEY, '0.21.0');
  await updateNotesIfDue('0.22.0', [], () => Promise.resolve([release('0.22.0', [])]));
  expect(updateNotes.open).toBe(false);
  expect(readText(LAST_VERSION_KEY)).toBe('0.22.0');
});
