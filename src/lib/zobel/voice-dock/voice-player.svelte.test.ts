import { beforeEach, describe, expect, test, vi } from 'vitest';

const player = vi.hoisted(() => ({
  state: null as null | { playing: boolean; ended: boolean; currentTime: number; duration: number },
  toggles: 0,
  pauses: 0,
  transcribing: false,
}));

vi.mock('$app/state', () => ({ page: { params: {} } }));
vi.mock('@tauri-apps/api/core', async (original) => ({
  ...(await original<typeof import('@tauri-apps/api/core')>()),
  invoke: vi.fn((command: string) => {
    if (command === 'plugin:native-audio|pause') player.pauses += 1;
    return Promise.resolve();
  }),
}));
vi.mock('#lib/platform/native-audio.svelte.js', () => ({
  playsNatively: () => true,
  nativeAudio: {
    of: () => player.state,
    toggle: () => {
      player.toggles += 1;
      player.state = { playing: true, ended: false, currentTime: 0, duration: 10 };
      return Promise.resolve();
    },
    seek: () => Promise.resolve(),
    setRate: () => Promise.resolve(),
  },
}));
vi.mock('../ai/transcripts.svelte.js', () => ({ transcribing: () => player.transcribing }));

const { zobelVoice } = await import('./voice-player.svelte.js');
const track = { url: 'blob:voice', name: 'Voice message' };

beforeEach(() => {
  player.state = null;
  player.toggles = 0;
  player.pauses = 0;
  player.transcribing = false;
});

describe('voice messages on a phone while one is transcribed', () => {
  test('a message held back by speech recognition still counts as playing, and pauses', async () => {
    await zobelVoice.toggle(track);
    expect(player.toggles).toBe(1);

    // Speech recognition takes the audio: the player stops reporting that it plays.
    player.transcribing = true;
    player.state = { playing: false, ended: false, currentTime: 2, duration: 10 };
    expect(zobelVoice.of(track.url)?.playing).toBe(true);

    await zobelVoice.toggle(track);
    expect(player.pauses).toBe(1);
    expect(player.toggles).toBe(1);
    expect(zobelVoice.of(track.url)?.playing).toBe(false);
  });

  test('without a transcription the player says what plays, as in Sable', async () => {
    await zobelVoice.toggle(track);
    player.state = { playing: false, ended: false, currentTime: 2, duration: 10 };

    expect(zobelVoice.of(track.url)?.playing).toBe(false);
    await zobelVoice.toggle(track);
    expect(player.toggles).toBe(2);
    expect(player.pauses).toBe(0);
  });
});

test('the queue is ordered, toggles a queued track and releases all media holds', async () => {
  const { voiceDock } = await import('./voice-player.svelte.js');
  const release = vi.fn();
  const hold = vi.fn(() => release);
  const one = { url: 'blob:one', name: 'One' };
  const two = { url: 'blob:two', name: 'Two' };
  await zobelVoice.toggle(track);
  voiceDock.enqueue(one, hold);
  voiceDock.enqueue(two, hold);
  expect(voiceDock.position(two.url)).toBe(2);
  voiceDock.enqueue(one, hold);
  expect(voiceDock.position(two.url)).toBe(1);
  expect(release).toHaveBeenCalledTimes(1);
  await voiceDock.advance();
  expect(voiceDock.queued).toBe(0);
  expect(voiceDock.track?.url).toBe(two.url);
  expect(release).toHaveBeenCalledTimes(2);
  voiceDock.enqueue(one, hold);
  voiceDock.stop();
  expect(voiceDock.queued).toBe(0);
  expect(release).toHaveBeenCalledTimes(3);
});
