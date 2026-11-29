/**
 * The native side of Zobel's AI (`plugins/tauri-plugin-zobel-ai`): Whisper and its models
 * on every native build, the system's speech recognizer on Android.
 */
import { Channel, invoke } from '@tauri-apps/api/core';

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

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(`plugin:zobel-ai|${command}`, args);
  } catch (error) {
    throw nativeError(error);
  }
}

export function aiStatus(): Promise<AiStatus> {
  return call<AiStatus>('status');
}

export function downloadWhisperModel(
  id: string,
  onProgress: (received: number, total: number) => void
): Promise<void> {
  const channel = new Channel<{ receivedBytes: number; totalBytes: number }>();
  channel.onmessage = (progress) => {
    onProgress(progress.receivedBytes, progress.totalBytes);
  };
  return call('download_model', { id, onProgress: channel });
}

export function cancelWhisperDownload(id: string): Promise<void> {
  return call('cancel_download', { id });
}

export function deleteWhisperModel(id: string): Promise<void> {
  return call('delete_model', { id });
}

export type NativeTranscript = { text: string; language?: string | null };

export function transcribeWithWhisper(
  model: string,
  language: string | null,
  pcm: Uint8Array,
  onProgress: (percent: number) => void
): Promise<NativeTranscript> {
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
