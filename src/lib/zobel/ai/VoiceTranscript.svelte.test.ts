// @vitest-environment happy-dom
import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('#lib/core/context.js');
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn(), Channel: class {} }));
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
  expect(container.textContent?.trim()).toBe('');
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
