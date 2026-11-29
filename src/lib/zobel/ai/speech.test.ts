import { expect, test } from 'vitest';

import { mayBeSpeech } from './speech.js';

const music = { title: 'Song', artist: 'Band', album: null, cover_art_blurhash: null };

test('voice messages and plain audio files may be speech, music is not', () => {
  expect(mayBeSpeech({ voice: true, metadata: music })).toBe(true);
  expect(mayBeSpeech({ voice: false, metadata: null })).toBe(true);
  expect(mayBeSpeech({ voice: false, metadata: { ...music, title: null, artist: null } })).toBe(
    true
  );
  expect(mayBeSpeech({ voice: false, metadata: music })).toBe(false);
  expect(mayBeSpeech({ voice: false, metadata: { ...music, title: null } })).toBe(false);
});
