// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
  isTauri: vi.fn(),
  Channel: class {
    onmessage: (value: unknown) => void = () => undefined;
  },
}));
vi.mock('@tauri-apps/plugin-os', () => ({ type: vi.fn() }));
vi.mock('#lib/ui/media-url.js', () => ({ loadMediaUrl: vi.fn() }));
vi.mock('./audio.js', () => ({ decodeToPcm16: vi.fn() }));
import { invoke, isTauri } from '@tauri-apps/api/core';
import { type as osType } from '@tauri-apps/plugin-os';
import { loadMediaUrl } from '#lib/ui/media-url.js';

import { decodeToPcm16 } from './audio.js';
import { reloadAiSettings, updateAiSettings } from './settings.svelte.js';
import {
  cancelTranscription,
  dictate,
  transcriptCount,
  failureOf,
  forgetAllTranscripts,
  jobOf,
  MAX_TRANSCRIPTS,
  parseTranscripts,
  setCollapsed,
  transcribe,
  transcriptOf,
} from './transcripts.svelte.js';

const fetcher = { session: null } as never;
const voice = { eventId: '$one', source: 'mxc://test.local/abc', mime: 'audio/ogg' };

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  reloadAiSettings();
  forgetAllTranscripts();
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(osType).mockReturnValue('android');
  vi.mocked(loadMediaUrl).mockResolvedValue('blob:voice');
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === 'blob:voice'
          ? new Response(new Uint8Array([7, 7, 7]))
          : Response.json({ text: 'Hallo aus der API' })
      )
    )
  );
  vi.mocked(decodeToPcm16).mockResolvedValue(new Uint8Array([1, 0, 2, 0]));
});

test('with speech to text off, nothing happens', async () => {
  await transcribe(fetcher, voice);
  expect(loadMediaUrl).not.toHaveBeenCalled();
  expect(transcriptOf('$one')).toBeUndefined();
});

test('an API transcript is kept with the message, also after a reload', async () => {
  updateAiSettings({ engine: 'api', provider: 'openai', keys: { openai: 'sk' } });
  await transcribe(fetcher, voice);
  expect(loadMediaUrl).toHaveBeenCalledWith(fetcher, voice.source, 0, 0, 'audio/ogg');
  expect(decodeToPcm16).not.toHaveBeenCalled();
  expect(transcriptOf('$one')).toMatchObject({ text: 'Hallo aus der API', engine: 'api' });
  expect(parseTranscripts(localStorage.getItem('zobel.ai.transcripts'))[0]?.[0]).toBe('$one');
  setCollapsed('$one', true);
  expect(transcriptOf('$one')?.collapsed).toBe(true);
});

test('Whisper gets decoded PCM, the chosen model and language, and reports progress', async () => {
  updateAiSettings({ engine: 'whisper', whisperModel: 'small', language: 'de' });
  let resolve: (value: unknown) => void = () => undefined;
  vi.mocked(invoke).mockImplementation((command, args) => {
    expect(command).toBe('plugin:zobel-ai|transcribe');
    const { request, onProgress } = args as {
      request: { model: string; language: string; pcm: string };
      onProgress: { onmessage: (value: number) => void };
    };
    expect(request).toEqual({ model: 'small', language: 'de', pcm: 'AQACAA==' });
    queueMicrotask(() => onProgress.onmessage(40));
    return new Promise((done) => (resolve = done));
  });
  const running = transcribe(fetcher, voice);
  await vi.waitFor(() => expect(jobOf('$one')?.progress).toBe(40));
  resolve({ text: ' Servus ', language: 'de' });
  await running;
  expect(transcriptOf('$one')).toMatchObject({ text: 'Servus', language: 'de', engine: 'whisper' });
  expect(jobOf('$one')).toBeUndefined();
});

test('the system recognizer asks for the microphone once and tries again', async () => {
  updateAiSettings({ engine: 'system' });
  let attempts = 0;
  vi.mocked(invoke).mockImplementation((command, args) => {
    if (command === 'plugin:zobel-ai|request_permissions') {
      return Promise.resolve({ microphone: 'granted' });
    }
    expect(command).toBe('plugin:zobel-ai|system_transcribe');
    expect((args as { language: string }).language).toBe('en');
    attempts++;
    return attempts === 1
      ? Promise.reject({ code: 'permission', message: 'no mic' })
      : Promise.resolve({ text: 'hello' });
  });
  await transcribe(fetcher, voice);
  expect(attempts).toBe(2);
  expect(transcriptOf('$one')?.text).toBe('hello');
});

test('a failure is shown with its code; cancelling is no failure', async () => {
  updateAiSettings({ engine: 'whisper' });
  vi.mocked(invoke).mockRejectedValue({ code: 'not_downloaded', message: 'no model' });
  await transcribe(fetcher, voice);
  expect(failureOf('$one')?.code).toBe('not_downloaded');

  let stop: (reason: unknown) => void = () => undefined;
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'plugin:zobel-ai|transcribe')
      return new Promise((_, reject) => (stop = reject));
    stop({ code: 'cancelled' });
    return Promise.resolve();
  });
  const running = transcribe(fetcher, voice);
  await vi.waitFor(() => expect(jobOf('$one')?.started).toBe(true));
  cancelTranscription('$one');
  await running;
  expect(failureOf('$one')).toBeUndefined();
  expect(invoke).toHaveBeenCalledWith('plugin:zobel-ai|cancel_transcription', undefined);
});

test('messages wait for each other', async () => {
  updateAiSettings({ engine: 'whisper' });
  const order: string[] = [];
  vi.mocked(invoke).mockImplementation(async () => {
    order.push('start');
    await new Promise((done) => setTimeout(done, 10));
    order.push('end');
    return { text: 'x' };
  });
  const first = transcribe(fetcher, voice);
  const second = transcribe(fetcher, { ...voice, eventId: '$two' });
  expect(jobOf('$two')?.started).toBe(false);
  await Promise.all([first, second]);
  expect(order).toEqual(['start', 'end', 'start', 'end']);
});

test('stored transcripts are read defensively and capped', () => {
  expect(parseTranscripts('nope')).toEqual([]);
  expect(
    parseTranscripts(
      JSON.stringify([
        ['$a', { text: 1 }],
        ['$b', { text: 'b', at: 1, engine: 'api' }],
      ])
    )
  ).toHaveLength(1);
  expect(MAX_TRANSCRIPTS).toBeGreaterThan(100);
});

test('dictation is local, independent of the voice-message provider and never cached', async () => {
  updateAiSettings({ engine: 'api', dictation: true, whisperModel: 'small', language: 'de' });
  vi.mocked(invoke).mockResolvedValue({ text: ' Hallo Welt ' });
  expect(await dictate(new Blob(['voice']), new AbortController().signal)).toBe('Hallo Welt');
  expect(invoke).toHaveBeenCalledWith(
    'plugin:zobel-ai|transcribe',
    expect.objectContaining({
      request: expect.objectContaining({ model: 'small', language: 'de' }),
    })
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(transcriptCount()).toBe(0);
});

test('a cancelled dictation never starts Whisper', async () => {
  const controller = new AbortController();
  const task = dictate(new Blob(['voice']), controller.signal);
  controller.abort();
  await expect(task).rejects.toMatchObject({ code: 'cancelled' });
  expect(invoke).not.toHaveBeenCalled();
});
