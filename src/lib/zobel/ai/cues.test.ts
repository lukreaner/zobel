import { expect, test } from 'vitest';
import { passages, validCues } from './cues.js';

test('cue offsets count UTF-16 code units and retain precise Whisper segment boundaries', () => {
  const text = 'Hi 😄 Wir kommen. Bitte warten!';
  expect(
    passages(
      text,
      [
        [0, 0],
        [6, 4700],
        [18, 7600],
      ],
      9000
    )
  ).toEqual([
    { text: 'Hi 😄', ms: 0, estimated: false },
    { text: 'Wir kommen.', ms: 4700, estimated: false },
    { text: 'Bitte warten!', ms: 7600, estimated: false },
  ]);
});

test('older transcripts without timing estimate by text length, bad synced offsets are refused', () => {
  const text = 'Hello. Anyone?';
  expect(passages(text, undefined, 10000)).toEqual([
    { text: 'Hello.', ms: 0, estimated: true },
    { text: 'Anyone?', ms: 5000, estimated: true },
  ]);
  for (const bad of [
    [],
    null,
    [[1, 0]],
    [[0, -1]],
    [[0, NaN]],
    [
      [0, 20],
      [8, 1],
    ],
    [
      [0, 1],
      [14, 9],
    ],
    [
      [0, 0],
      [0, 2],
    ],
  ]) {
    expect(validCues(bad, text)).toBe(false);
  }
});
