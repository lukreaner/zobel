// @vitest-environment happy-dom
import HouseIcon from 'phosphor-svelte/lib/HouseIcon';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { readText, writeText } from '#lib/platform/local-json.js';

import type { ZobelFeature } from '../features.js';
import {
  featuresSince,
  finishUpdateNotes,
  updateNotes,
  updateNotesIfDue,
} from './update-notes.svelte.js';
import { LAST_VERSION_KEY, WELCOME_KEY, WELCOME_VERSION, finishWelcome } from './welcome.svelte.js';

function feature(id: string, since: string): ZobelFeature {
  return { id, since, group: 'look', icon: HouseIcon, links: [] };
}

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
  updateNotes.version = '';
});

const ids = (features: readonly ZobelFeature[]) => features.map((item) => item.id);

test('an update lists what came after the version before, up to this one', () => {
  expect(ids(featuresSince('0.19.0', '0.21.0', FEATURES))).toEqual(['before', 'fresh', 'fresher']);
  expect(ids(featuresSince('0.20.0', '0.21.0', FEATURES))).toEqual(['fresh', 'fresher']);
});

test('without a version before, only what this version brought', () => {
  expect(ids(featuresSince(null, '0.21.0', FEATURES))).toEqual(['fresh', 'fresher']);
});

test('the first start of a new version opens the notes, once', () => {
  writeText(LAST_VERSION_KEY, '0.20.0');
  updateNotesIfDue('0.21.0', FEATURES);
  expect(updateNotes.open).toBe(true);
  expect(updateNotes.version).toBe('0.21.0');
  expect(ids(updateNotes.features)).toEqual(['fresh', 'fresher']);

  finishUpdateNotes();
  expect(readText(LAST_VERSION_KEY)).toBe('0.21.0');
  updateNotesIfDue('0.21.0', FEATURES);
  expect(updateNotes.open).toBe(false);
});

test('an update with nothing new opens nothing but counts as seen', () => {
  writeText(LAST_VERSION_KEY, '0.21.0');
  updateNotesIfDue('0.21.1', FEATURES);
  expect(updateNotes.open).toBe(false);
  expect(readText(LAST_VERSION_KEY)).toBe('0.21.1');
});

test('a new device gets the welcome, which counts as having seen this version', () => {
  localStorage.clear();
  updateNotesIfDue('0.21.0', FEATURES);
  expect(updateNotes.open).toBe(false);
  finishWelcome();
  // A development build has no version to remember; a release writes its own.
  updateNotesIfDue('0.21.0', FEATURES);
  expect(updateNotes.open).toBe(true);
});

test('going back to an older version shows nothing', () => {
  writeText(LAST_VERSION_KEY, '0.22.0');
  updateNotesIfDue('0.21.0', FEATURES);
  expect(updateNotes.open).toBe(false);
});

test('a development build never shows the notes', () => {
  updateNotesIfDue(null, FEATURES);
  expect(updateNotes.open).toBe(false);
});
