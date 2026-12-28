import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import VoiceMessagePlayer from '#lib/ui/VoiceMessagePlayer.svelte';
import { render } from 'vitest-browser-svelte';
import voiceUrl from '../../../../tests/e2e/fixtures/zobel-voice.ogg?url';
import { voicePlayback } from '#lib/ui/voice-playback.svelte.js';
import { voiceDock, zobelVoice } from './voice-player.svelte.js';
import VoiceDock from './VoiceDock.svelte';

vi.mock('#lib/rooms/room-list.svelte.js', async (original) => ({
  ...(await original<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [] }),
}));

test('when the first voice ends the persistent dock plays the queued audio and gives up its URL', async () => {
  const blob = await (await fetch(voiceUrl)).blob();
  const first = { url: URL.createObjectURL(blob), name: 'First' };
  const second = { url: URL.createObjectURL(blob), name: 'Second' };
  const release = vi.fn(() => {
    URL.revokeObjectURL(second.url);
  });
  const volume = voicePlayback.volume;
  onTestFinished(() => {
    voiceDock.stop();
    voiceDock.setVolume(volume);
    URL.revokeObjectURL(first.url);
    URL.revokeObjectURL(second.url);
  });
  voiceDock.setVolume(0);
  const dock = await render(VoiceDock, { variant: 'float' });
  const player = await render(VoiceMessagePlayer, {
    url: first.url,
    body: first.name,
    durationMs: 1500,
    waveform: [1, 0.75, 0.5],
  });
  await page.getByRole('button', { name: 'Play voice message' }).click();
  await expect.poll(() => voiceDock.state?.playing).toBe(true);
  await page.getByRole('button', { name: 'Pause voice message' }).click();
  await expect.poll(() => voiceDock.state?.playing).toBe(false);
  const queued = await render(VoiceMessagePlayer, {
    url: second.url,
    body: second.name,
    durationMs: 1500,
    waveform: [0, 1, 0],
    hold: () => release,
  });
  await page.getByRole('button', { name: 'Add to queue' }).click();
  expect(voiceDock.queued).toBe(1);
  await player.unmount();
  await queued.unmount();
  expect(release).not.toHaveBeenCalled();
  await zobelVoice.seek(first, 1.3);
  await zobelVoice.toggle(first);
  await expect.poll(() => voiceDock.track?.url).toBe(second.url);
  await expect.poll(() => voiceDock.state?.playing).toBe(true);
  expect(voiceDock.queued).toBe(0);
  expect(release).toHaveBeenCalledOnce();
  await dock.unmount();
  expect(voiceDock.track).toBeNull();
});

test('leaving an account during a delayed load cannot restart the audio', async () => {
  const blob = await (await fetch(voiceUrl)).blob();
  const url = URL.createObjectURL(blob);
  onTestFinished(() => {
    voiceDock.stop();
    URL.revokeObjectURL(url);
  });
  const pending = zobelVoice.toggle({ url, name: 'Delayed' });
  voiceDock.stop();
  await pending;
  expect(voiceDock.track).toBeNull();
  expect(zobelVoice.of(url)).toBeNull();
});
