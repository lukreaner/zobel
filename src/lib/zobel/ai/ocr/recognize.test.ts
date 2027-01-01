import { expect, test, vi } from 'vitest';
import { recognizer } from './recognize';

test('progress keeps the worker responsive to cancellation and is not a recognition result', async () => {
  const terminate = vi.fn();
  const postMessage = vi.fn();
  const worker = { postMessage, terminate, onmessage: (_event: { data: unknown }) => {} };
  vi.stubGlobal('Worker', function Worker() {
    return worker;
  });
  try {
    const controller = new AbortController();
    const engine = recognizer('classic', controller.signal);
    const progress = vi.fn();
    const first = engine.read(new Blob(), progress);
    worker.onmessage({ data: { phase: 'preparingImage' } });
    worker.onmessage({ data: { phase: 'readingImage', percent: 52 } });
    expect(progress).toHaveBeenLastCalledWith({ phase: 'readingImage', percent: 52 });
    worker.onmessage({ data: 'result' });
    expect(await first).toBe('result');
    const next = engine.read(new Blob(), progress);
    expect(postMessage).toHaveBeenCalledTimes(2);
    worker.onmessage({ data: { phase: 'readingImage', percent: 10 } });
    controller.abort();
    await expect(next).rejects.toThrow('OCR interrupted');
    expect(terminate).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
