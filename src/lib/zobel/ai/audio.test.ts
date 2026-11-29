import { expect, test } from 'vitest';

import { toPcm16 } from './audio.js';
import { memoryFit } from './memory.js';

test('channels are mixed down to little-endian 16-bit samples', () => {
  const pcm = toPcm16([new Float32Array([0, 1, -1, 0.5]), new Float32Array([0, 1, -1, -0.5])]);
  const view = new DataView(pcm.buffer);
  expect([0, 1, 2, 3].map((index) => view.getInt16(index * 2, true))).toEqual([
    0, 32767, -32768, 0,
  ]);
  expect(toPcm16([new Float32Array([2])])).toEqual(new Uint8Array([0xff, 0x7f]));
});

test('a model fits, is tight or too much for the free memory', () => {
  const gb = 1024 ** 3;
  expect(memoryFit(0.2 * gb, { availableBytes: 3 * gb })).toBe('fits');
  expect(memoryFit(0.8 * gb, { availableBytes: 1 * gb })).toBe('tight');
  expect(memoryFit(1.2 * gb, { availableBytes: 1 * gb })).toBe('too-much');
  expect(memoryFit(1, null)).toBeNull();
});
