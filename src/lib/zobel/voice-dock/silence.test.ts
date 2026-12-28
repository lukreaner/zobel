import { expect, test } from 'vitest';
import { silentPauses, silenceTarget } from './silence.js';

test('skip long silence only, preserve edges and never skip an entirely quiet recording', () => {
  const samples = new Int16Array(4 * 16000);
  const pcm = new Uint8Array(samples.buffer);
  expect(silentPauses(pcm)).toEqual([]);
  samples.fill(500);
  samples.fill(1, 16000, 48000);
  samples.fill(1, 3200, 8000);
  const pauses = silentPauses(pcm);
  expect(pauses).toEqual([{ from: 1.13, to: 2.82 }]);
  expect(silenceTarget(pauses, 0.4)).toBeUndefined();
  expect(silenceTarget(pauses, 2)).toBe(2.82);
  expect(silenceTarget(pauses, 2.8)).toBeUndefined();
});
