// @vitest-environment happy-dom
import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('#lib/core/context.js');
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn(), Channel: vi.fn() }));
vi.mock('@tauri-apps/plugin-os', () => ({ type: vi.fn() }));
vi.mock('./transcripts.svelte.js', async (original) => ({
  ...(await original<typeof import('./transcripts.svelte.js')>()),
  transcribe: vi.fn(),
}));
import { isTauri } from '@tauri-apps/api/core';

import { reloadAiSettings, updateAiSettings } from './settings.svelte.js';
import { forgetAllTranscripts, rememberTranscript, transcribe } from './transcripts.svelte.js';
import VoiceTranscript from './VoiceTranscript.svelte';

const props = { eventId: '$voice', source: 'mxc://test.local/v', mime: 'audio/ogg' };

beforeEach(() => {
  vi.mocked(transcribe).mockReset();
  vi.mocked(isTauri).mockReturnValue(false);
  localStorage.clear();
  reloadAiSettings();
  forgetAllTranscripts();
});

test('nothing shows while speech to text is off', () => {
  const { container } = render(VoiceTranscript, props);
  expect(container.textContent.trim()).toBe('');
});

test('a button transcribes the voice message', async () => {
  updateAiSettings({ engine: 'api' });
  render(VoiceTranscript, props);
  await userEvent.click(screen.getByRole('button', { name: 'Transcribe' }));
  expect(transcribe).toHaveBeenCalledWith(expect.anything(), props);
});

test('the transcript shows under the message and folds away', async () => {
  updateAiSettings({ engine: 'api' });
  rememberTranscript('$voice', {
    text: 'Bring bitte Brot mit',
    at: 1,
    engine: 'api',
    language: null,
  });
  render(VoiceTranscript, props);
  const toggle = screen.getByRole('button', { name: 'Transcript' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Bring bitte Brot mit')).toBeInTheDocument();
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Bring bitte Brot mit')).not.toBeInTheDocument();
});

test('play a precise segment, insert an unsent quote and switch to local highlights', async () => {
  const text = 'Hallo. Wie geht es dir? Morgen geht es los!';
  const playAt = vi.fn(async () => {});
  const onQuote = vi.fn(() => true);
  rememberTranscript('$voice', {
    text,
    at: 1,
    engine: 'whisper',
    language: 'de',
    cues: [
      [0, 0],
      [7, 2300],
      [24, 5700],
    ],
  });
  render(VoiceTranscript, { ...props, controls: { duration: 9, playAt }, onQuote });
  await userEvent.click(screen.getByRole('button', { name: /Play from 0:02/ }));
  expect(playAt).toHaveBeenCalledWith(2.3);
  await userEvent.click(screen.getByRole('button', { name: /Quote this section at 0:02/ }));
  expect(onQuote).toHaveBeenCalledWith('[0:02] “Wie geht es dir?” ');
  await userEvent.click(screen.getByRole('button', { name: 'Highlights' }));
  expect(screen.getByText('Morgen geht es los!')).toBeInTheDocument();
  expect(screen.queryByText('Hallo.')).toBeNull();
});
