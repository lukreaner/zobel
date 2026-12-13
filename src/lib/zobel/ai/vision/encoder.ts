let worker: Worker | undefined;
let release: ReturnType<typeof setTimeout> | undefined;
let rejectCurrent: ((error: Error) => void) | undefined;
let queue: Promise<unknown> = Promise.resolve();
let generation = 0;

export function stopEncoder() {
  generation++;
  clearTimeout(release);
  worker?.terminate();
  worker = undefined;
  rejectCurrent?.(new Error('Encoder stopped'));
  rejectCurrent = undefined;
}

export function embed(data: string): Promise<Float32Array>;
export function embed(data: Uint8Array<ArrayBuffer>): Promise<Float32Array | null>;
export function embed(data: string | Uint8Array<ArrayBuffer>) {
  const token = generation;
  const task = queue.then(
    () =>
      new Promise<Float32Array | null>((resolve, reject) => {
        if (token !== generation) {
          reject(new Error('Cancelled'));
          return;
        }
        clearTimeout(release);
        const current = (worker ??= new Worker(new URL('./clip.worker.ts', import.meta.url), {
          type: 'module',
        }));
        rejectCurrent = reject;
        release = setTimeout(stopEncoder, 120000);
        current.onerror = () => stopEncoder();
        current.onmessage = ({
          data: result,
        }: MessageEvent<Float32Array | null | { error: string }>) => {
          clearTimeout(release);
          release = setTimeout(stopEncoder, 45000);
          rejectCurrent = undefined;
          if (result instanceof Float32Array || (result === null && typeof data !== 'string'))
            resolve(result);
          else reject(new Error(result?.error ?? 'Invalid text embedding'));
        };
        current.postMessage(data);
      })
  );
  queue = task.catch(() => undefined);
  return task;
}
