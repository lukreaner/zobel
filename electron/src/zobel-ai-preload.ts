/**
 * Zobel: the page's side of Whisper in the desktop app (`zobel-ai.ts`), exposed as
 * `sableElectron.zobelAi` when the native module loaded. src/lib/zobel/ai/native.ts uses it.
 */
import { ipcRenderer } from 'electron';

export function zobelAiBridge() {
  if (!process.argv.includes('--zobel-whisper')) return undefined;
  return {
    status: () => ipcRenderer.invoke('zobel-ai-status') as Promise<unknown>,
    progress: () => ipcRenderer.invoke('zobel-ai-progress') as Promise<unknown>,
    download: (id: string) => ipcRenderer.invoke('zobel-ai-download', id) as Promise<void>,
    cancelDownload: (id: string) =>
      ipcRenderer.invoke('zobel-ai-cancel-download', id) as Promise<void>,
    delete: (id: string) => ipcRenderer.invoke('zobel-ai-delete', id) as Promise<void>,
    transcribe: (model: string, language: string | null, pcm: Uint8Array) =>
      ipcRenderer.invoke('zobel-ai-transcribe', model, language, pcm) as Promise<unknown>,
    cancelTranscription: () => ipcRenderer.invoke('zobel-ai-cancel-transcription') as Promise<void>,
  };
}
