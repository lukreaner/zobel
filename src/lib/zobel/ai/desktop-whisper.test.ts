import { afterEach, expect, test, vi } from 'vitest';

import { TranscriptionError } from './errors.js';
import {
  aiStatus,
  desktopError,
  desktopWhisper,
  downloadWhisperModel,
  transcribeWithWhisper,
} from './native.js';

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: vi.fn(),
  Channel: class {},
}));

function bridge(zobelAi: unknown): void {
  vi.stubGlobal('sableElectron', { platform: 'linux', zobelAi });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('the desktop app has Whisper only when its module loaded', () => {
  bridge(undefined);
  expect(desktopWhisper()).toBe(false);
  bridge({});
  expect(desktopWhisper()).toBe(true);
});

test('the module’s errors keep their code through Electron', () => {
  const error = desktopError(
    new Error(
      'Error invoking remote method \'zobel-ai-download\': Error: {"code":"network","message":"offline"}'
    )
  );
  expect(error).toBeInstanceOf(TranscriptionError);
  expect(error.code).toBe('network');
});

test('status comes from the desktop module', async () => {
  const status = { memory: null, whisper: { unsupported: null, threads: 8, models: [] } };
  bridge({ status: () => Promise.resolve(status) });
  await expect(aiStatus()).resolves.toEqual(status);
});

test('a download reports the progress the module tells', async () => {
  vi.useFakeTimers();
  let finish: () => void = () => {};
  const seen: number[] = [];
  bridge({
    download: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    progress: () =>
      Promise.resolve({ downloads: { base: { receivedBytes: 50, totalBytes: 100 } } }),
  });
  const done = downloadWhisperModel('base', (received) => seen.push(received));
  await vi.advanceTimersByTimeAsync(450);
  finish();
  await done;
  expect(seen).toContain(50);
});

test('a transcription hands over the PCM and returns the module’s transcript', async () => {
  const transcribe = vi.fn(() => Promise.resolve({ text: 'Hallo', language: 'de' }));
  bridge({ transcribe, progress: () => Promise.resolve({}) });
  const pcm = new Uint8Array([1, 0, 2, 0]);
  await expect(transcribeWithWhisper('base', 'de', pcm, () => {})).resolves.toEqual({
    text: 'Hallo',
    language: 'de',
  });
  expect(transcribe).toHaveBeenCalledWith('base', 'de', pcm);
});
