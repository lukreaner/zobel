import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TrimRecording from './TrimRecording.svelte';
import voiceUrl from '../../../../tests/e2e/fixtures/zobel-voice.ogg?url';
import { measureAttachment } from '#lib/core/attachment-info.js';
import { decodeRecording, trimRecording } from './trim.js';

test('the outgoing Ogg contains only the chosen audio and refreshed voice metadata', async () => {
  const file = new File([await (await fetch(voiceUrl)).blob()], 'message.ogg', {
    type: 'audio/ogg',
  });
  const input = await decodeRecording(file);
  const signal = new AbortController().signal;
  const clip = await trimRecording(input, 0.3, 0.9, signal);
  const result = await decodeRecording(clip);
  expect(result.duration).toBeCloseTo(0.6, 1);
  expect(clip.type).toBe('audio/ogg');
  const { info } = await measureAttachment(clip);
  expect(info?.voice).toBe(true);
  expect(info?.duration_ms).toBe(600);
  expect(info?.waveform).toHaveLength(40);
  await expect(trimRecording(input, 1, 0.5, signal)).rejects.toThrow();
});

test('on a phone the two trim controls change the outgoing clip before sending', async () => {
  await page.viewport(360, 740);
  const file = new File([await (await fetch(voiceUrl)).blob()], 'message.ogg', {
    type: 'audio/ogg',
  });
  const onSend = vi.fn<(clip: File) => void>();
  const onCancel = vi.fn();
  await render(TrimRecording, { file, onSend, onCancel });
  const from = page.getByRole('slider', { name: /Start/ });
  await expect.element(from).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  const to = page.getByRole('slider', { name: /End/ });
  await from.fill('0.2');
  await to.fill('1.1');
  expect(onSend).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Send voice message' }).click();
  await expect.poll(() => onSend.mock.calls.length).toBe(1);
  const { info } = await measureAttachment(onSend.mock.calls[0][0]);
  expect(info?.duration_ms).toBe(900);
  expect(onCancel).not.toHaveBeenCalled();
});

test('trim does not leak audio from either side of the selection', async () => {
  const pcm = new AudioBuffer({ length: 48000, sampleRate: 48000, numberOfChannels: 1 });
  const data = pcm.getChannelData(0);
  for (let i = 0; i < data.length; i++) if (i < 12000 || i >= 36000) data[i] = Math.sin(i / 10);
  const clip = await trimRecording(pcm, 0.25, 0.75, new AbortController().signal);
  const played = await decodeRecording(clip);
  const volume = played.getChannelData(0).reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  expect(volume).toBeLessThan(0.001);
  expect(played.duration).toBeCloseTo(0.5, 2);
});
