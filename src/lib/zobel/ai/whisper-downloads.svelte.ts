/**
 * Model downloads outlive the settings page: the native side keeps downloading when the
 * page is left, and its progress lands here.
 */
import { SvelteMap } from 'svelte/reactivity';

import { TranscriptionError } from './errors.js';
import { downloadWhisperModel } from './native.js';

export type DownloadState = { received: number; total: number };

const downloads = new SvelteMap<string, DownloadState>();
const failures = new SvelteMap<string, TranscriptionError>();

export function downloadOf(id: string): DownloadState | undefined {
  return downloads.get(id);
}

export function downloadFailureOf(id: string): TranscriptionError | undefined {
  return failures.get(id);
}

/** Resolves once the model is there; a cancelled download resolves too. */
export async function startDownload(id: string, total: number, onDone: () => void): Promise<void> {
  if (downloads.has(id)) return;
  failures.delete(id);
  downloads.set(id, { received: 0, total });
  try {
    await downloadWhisperModel(id, (received, size) => {
      downloads.set(id, { received, total: size });
    });
  } catch (error) {
    const failure =
      error instanceof TranscriptionError
        ? error
        : new TranscriptionError('download', String(error));
    if (failure.code !== 'cancelled') failures.set(id, failure);
  } finally {
    downloads.delete(id);
    onDone();
  }
}
