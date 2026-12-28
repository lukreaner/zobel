/**
 * The native side of Zobel's AI (`plugins/tauri-plugin-zobel-ai`): Whisper and its models
 * on every native build, the system's speech recognizer on Android. The desktop app runs the
 * same Whisper through Electron (`electron/src/zobel-ai.ts`, `sableElectron.zobelAi`), which
 * cannot stream progress back, so the page asks for it while a download or transcription runs.
 */
import { Channel, invoke, isTauri } from '@tauri-apps/api/core';

import { electronBridge } from '#lib/platform/electron.js';

import type { Cue } from './cues.js';
import { bytesToBase64, TranscriptionError } from './errors.js';

export type WhisperModel = {
  id: string;
  file: string;
  bytes: number;
  ramBytes: number;
  downloaded: boolean;
  partialBytes: number;
  downloading: boolean;
};

export type AiStatus = {
  memory: { totalBytes: number; availableBytes: number } | null;
  whisper: {
    /** Why Whisper cannot run on this device (`cpu`), or none. */
    unsupported: string | null;
    threads: number;
    models: WhisperModel[];
  };
};

export type SystemStatus = {
  status: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  /** The recognizer's tag for the language, such as `de-DE`. */
  language?: string;
  reason?: string;
  installed?: string[];
};

type NativeError = { code?: unknown; message?: unknown };

/** Rust answers `{ code, message }`, Kotlin `{ code, message }` or a bare message. */
export function nativeError(error: unknown): TranscriptionError {
  if (error instanceof TranscriptionError) return error;
  if (typeof error === 'object' && error !== null) {
    const { code, message } = error as NativeError;
    if (typeof code === 'string') {
      return new TranscriptionError(code, typeof message === 'string' ? message : code);
    }
  }
  return new TranscriptionError('internal', String(error));
}

/** What `electron/src/zobel-ai-preload.ts` hands the page. */
interface DesktopAi {
  status(): Promise<unknown>;
  progress(): Promise<unknown>;
  download(id: string): Promise<void>;
  cancelDownload(id: string): Promise<void>;
  delete(id: string): Promise<void>;
  transcribe(model: string, language: string | null, pcm: Uint8Array): Promise<unknown>;
  cancelTranscription(): Promise<void>;
}

type DesktopProgress = {
  downloads?: Record<string, { receivedBytes: number; totalBytes: number }>;
  transcription?: number | null;
};

const POLL_MS = 400;

function desktopAi(): DesktopAi | undefined {
  return (electronBridge() as { zobelAi?: DesktopAi } | undefined)?.zobelAi;
}

/** Whether this desktop app has Whisper (its native module loaded). */
export function desktopWhisper(): boolean {
  return !isTauri() && desktopAi() !== undefined;
}

/** Electron wraps the module's `{ code, message }` in "Error invoking remote method …". */
export function desktopError(error: unknown): TranscriptionError {
  const message = error instanceof Error ? error.message : String(error);
  const json = /\{.*\}/.exec(message)?.[0];
  if (json) {
    try {
      return nativeError(JSON.parse(json));
    } catch {
      // Not the module's JSON; fall through.
    }
  }
  return nativeError(error);
}

/** Runs `work` on the desktop app, asking for its progress until it is done. */
async function withProgress<T>(
  work: (ai: DesktopAi) => Promise<T>,
  report: (progress: DesktopProgress) => void
): Promise<T> {
  const ai = desktopAi();
  if (!ai) throw new TranscriptionError('unsupported', 'no whisper here');
  let done = false;
  const poll = async (): Promise<void> => {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (done) return;
      try {
        report((await ai.progress()) as DesktopProgress);
      } catch {
        return;
      }
    }
  };
  void poll();
  try {
    return await work(ai);
  } catch (error) {
    throw desktopError(error);
  } finally {
    done = true;
  }
}

async function desktop<T>(work: (ai: DesktopAi) => Promise<unknown>): Promise<T> {
  const ai = desktopAi();
  if (!ai) throw new TranscriptionError('unsupported', 'no whisper here');
  try {
    return (await work(ai)) as T;
  } catch (error) {
    throw desktopError(error);
  }
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(`plugin:zobel-ai|${command}`, args);
  } catch (error) {
    throw nativeError(error);
  }
}

export function aiStatus(): Promise<AiStatus> {
  if (desktopWhisper()) return desktop<AiStatus>((ai) => ai.status());
  return call<AiStatus>('status');
}

export function downloadWhisperModel(
  id: string,
  onProgress: (received: number, total: number) => void
): Promise<void> {
  if (desktopWhisper()) {
    return withProgress(
      (ai) => ai.download(id),
      (progress) => {
        const now = progress.downloads?.[id];
        if (now) onProgress(now.receivedBytes, now.totalBytes);
      }
    );
  }
  const channel = new Channel<{ receivedBytes: number; totalBytes: number }>();
  channel.onmessage = (progress) => {
    onProgress(progress.receivedBytes, progress.totalBytes);
  };
  return call('download_model', { id, onProgress: channel });
}

export function cancelWhisperDownload(id: string): Promise<void> {
  if (desktopWhisper()) return desktop((ai) => ai.cancelDownload(id));
  return call('cancel_download', { id });
}

export function deleteWhisperModel(id: string): Promise<void> {
  if (desktopWhisper()) return desktop((ai) => ai.delete(id));
  return call('delete_model', { id });
}

export type NativeTranscript = { text: string; language?: string | null; cues?: Cue[] };

export function transcribeWithWhisper(
  model: string,
  language: string | null,
  pcm: Uint8Array,
  onProgress: (percent: number) => void
): Promise<NativeTranscript> {
  if (desktopWhisper()) {
    return withProgress(
      (ai) => ai.transcribe(model, language, pcm) as Promise<NativeTranscript>,
      (progress) => {
        if (typeof progress.transcription === 'number') {
          onProgress(Math.max(0, Math.min(100, progress.transcription)));
        }
      }
    );
  }
  const channel = new Channel<number>();
  channel.onmessage = (percent) => {
    onProgress(Math.max(0, Math.min(100, percent)));
  };
  return call<NativeTranscript>('transcribe', {
    request: { model, language, pcm: bytesToBase64(pcm) },
    onProgress: channel,
  });
}

export function cancelWhisper(): Promise<void> {
  if (desktopWhisper()) return desktop((ai) => ai.cancelTranscription());
  return call('cancel_transcription');
}

export function systemStatus(language: string): Promise<SystemStatus> {
  return call<SystemStatus>('system_status', { language });
}

export function downloadSystemLanguage(language: string): Promise<{ result: string }> {
  return call('system_download', { language });
}

export function cancelSystem(): Promise<void> {
  return call('system_cancel');
}

async function microphoneGranted(): Promise<boolean> {
  const states = await call<Record<string, string>>('request_permissions', {
    permissions: ['microphone'],
  });
  return states.microphone === 'granted';
}

/** Android's recognizer insists on the microphone permission, even for audio it is handed. */
export async function transcribeWithSystem(
  language: string,
  pcm: Uint8Array
): Promise<NativeTranscript> {
  const args = { language, pcm: bytesToBase64(pcm) };
  try {
    return await call<NativeTranscript>('system_transcribe', args);
  } catch (error) {
    if (!(error instanceof TranscriptionError) || error.code !== 'permission') throw error;
    if (!(await microphoneGranted())) throw error;
    return call<NativeTranscript>('system_transcribe', args);
  }
}
