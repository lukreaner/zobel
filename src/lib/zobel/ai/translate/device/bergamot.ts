/** The page's side of `bergamot.worker.ts`: one job after another, and gone when idle. */
import glueUrl from '@browsermt/bergamot-translator/worker/bergamot-translator-worker.js?url';
import wasmUrl from '@browsermt/bergamot-translator/worker/bergamot-translator-worker.wasm?url';

import { directionFiles } from './models.js';

/** Its memory goes back to the phone soon after the last message. */
const IDLE_MS = 45_000;
const STUCK_MS = 120_000;

let worker: Worker | undefined;
let loaded: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let fail: ((error: Error) => void) | undefined;
let queue: Promise<unknown> = Promise.resolve();

export function stopBergamot(): void {
  clearTimeout(timer);
  worker?.terminate();
  worker = undefined;
  loaded = [];
  fail?.(new Error('Translator stopped'));
  fail = undefined;
}

function ask(job: object, transfer: Transferable[] = []): Promise<string | null> {
  const current = worker;
  if (!current) return Promise.reject(new Error('Translator stopped'));
  return new Promise((resolve, reject) => {
    clearTimeout(timer);
    timer = setTimeout(stopBergamot, STUCK_MS);
    fail = reject;
    current.onerror = stopBergamot;
    current.onmessage = ({ data }: MessageEvent<{ text: string | null } | { error: string }>) => {
      clearTimeout(timer);
      timer = setTimeout(stopBergamot, IDLE_MS);
      fail = undefined;
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.text);
    };
    current.postMessage(job, transfer);
  });
}

async function run(text: string, route: readonly string[]): Promise<string> {
  // Another pair of languages takes the place of the last: two models at a time are enough.
  if (worker && !route.every((key) => loaded.includes(key)) && loaded.length > 1) stopBergamot();
  if (!worker) {
    const wasm = await (await fetch(wasmUrl)).arrayBuffer();
    worker = new Worker(new URL('./bergamot.worker.ts', import.meta.url));
    await ask({ kind: 'start', glue: new URL(glueUrl, location.href).href, wasm }, [wasm]);
  }
  for (const key of route) {
    if (loaded.includes(key)) continue;
    const files = await directionFiles(key);
    await ask({ kind: 'model', key, files }, [files.model, files.lex, ...files.vocabs]);
    loaded.push(key);
  }
  return (await ask({ kind: 'translate', keys: [...route], text })) ?? '';
}

export function translateOnDevice(text: string, route: readonly string[]): Promise<string> {
  const task = queue.then(() => run(text, route));
  queue = task.catch(() => {
    // A translator that failed once starts anew for the next message.
    stopBergamot();
  });
  return task;
}
