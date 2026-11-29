import { expect, test } from 'vitest';

import voiceUrl from '../../../../tests/e2e/fixtures/zobel-voice.ogg?url';

import { decodeToPcm16, SAMPLE_RATE } from './audio.js';

test('an Ogg Opus voice message becomes 16 kHz mono PCM', async () => {
  const bytes = new Uint8Array(await (await fetch(voiceUrl)).arrayBuffer());
  const pcm = await decodeToPcm16(bytes);
  const samples = pcm.length / 2;
  // 1.5 seconds of a 440 Hz tone, recorded at 48 kHz.
  expect(samples / SAMPLE_RATE).toBeCloseTo(1.5, 1);
  const view = new DataView(pcm.buffer);
  let peak = 0;
  for (let index = 0; index < samples; index++) {
    peak = Math.max(peak, Math.abs(view.getInt16(index * 2, true)));
  }
  // ffmpeg's sine source plays at an eighth of full scale.
  expect(peak).toBeGreaterThan(3000);
});

test('something that is no audio fails with a code', async () => {
  await expect(decodeToPcm16(new Uint8Array([1, 2, 3, 4]))).rejects.toMatchObject({
    code: 'decode',
  });
});
