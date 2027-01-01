import type { LocalModel } from './models';

export type OcrProgress =
  | { phase: 'preparingImage' }
  | { phase: 'readingImage'; percent: number | null };

export class ModelError extends Error {}

/** A scan runs serially. A stalled or cancelled job always releases the worker. */
export function recognizer(model: LocalModel, signal: AbortSignal) {
  let worker: Worker | undefined;
  let jobs = 0;
  function stop() {
    worker?.terminate();
    worker = undefined;
    jobs = 0;
  }
  function read(blob: Blob, progress?: (step: OcrProgress) => void) {
    return new Promise<string>((resolve, reject) => {
      signal.throwIfAborted();
      if (jobs >= 60) stop();
      const session = (worker ??= new Worker(new URL('./recognize.worker.ts', import.meta.url), {
        type: 'module',
      }));
      jobs++;
      const done = () => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        done();
        stop();
        reject(new Error('OCR interrupted'));
      };
      const timeout = setTimeout(cancel, 60000);
      signal.addEventListener('abort', cancel, { once: true });
      session.onerror = () => {
        done();
        stop();
        reject(new ModelError());
      };
      session.onmessage = ({ data }: MessageEvent<string | null | false | OcrProgress>) => {
        if (data && typeof data === 'object') {
          progress?.(data);
          return;
        }
        done();
        if (typeof data === 'string') resolve(data);
        else reject(data === false ? new ModelError() : new Error('Invalid media'));
      };
      session.postMessage({ model, blob, reportProgress: !!progress });
    });
  }
  return { read, stop };
}
