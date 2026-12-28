import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BYTE_LIMIT, pdfPageCount, TEXT_LIMIT } from './documents';
import { mistralOcr, MistralOcrError } from './mistral';

vi.mock('./documents', async (original) => ({
  ...(await original<typeof import('./documents')>()),
  pdfPageCount: vi.fn(),
}));

const request = vi.fn<typeof fetch>();
const key = 'example-key';
const encode = (text: string) => new TextEncoder().encode(text);
const pdf = encode('%PDF-1.7\n%%EOF');
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0]);
const image = (signal = new AbortController().signal) => mistralOcr(png, 'image', key, signal);

beforeEach(() => {
  vi.stubGlobal('fetch', request);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetAllMocks();
});

function payload(): unknown {
  expect(request).toHaveBeenCalledOnce();
  const body = request.mock.calls[0][1]?.body;
  if (typeof body !== 'string') throw new Error('Expected JSON body');
  return JSON.parse(body);
}

test('sends only the selected image bytes as an inline data URI with the key in the header', async () => {
  request.mockResolvedValue(Response.json({ pages: [{ markdown: '  Train 17:30  ' }] }));
  const buffer = new Uint8Array([1, 2, ...png, 3]);
  await expect(
    mistralOcr(buffer.subarray(2, -1), 'image', ' ' + key + ' ', new AbortController().signal)
  ).resolves.toBe('Train 17:30');
  const [url, options] = request.mock.calls[0];
  expect(url).toBe('https://api.mistral.ai/v1/ocr');
  expect(options?.signal).toBeInstanceOf(AbortSignal);
  expect(options).toMatchObject({
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  expect(payload()).toEqual({
    model: 'mistral-ocr-latest',
    document: { type: 'image_url', image_url: 'data:image/png;base64,iVBORw0KGgoAAA==' },
    include_image_base64: false,
  });
  expect(pdfPageCount).not.toHaveBeenCalled();
});

test.each([
  ['jpeg', new Uint8Array([255, 216, 255, 224])],
  ['gif', encode('GIF89a')],
  ['webp', encode('RIFF1234WEBP')],
  ['heic', encode('0000ftypheic')],
  ['avif', encode('0000ftypavif')],
  ['tiff', new Uint8Array([73, 73, 42, 0, 8, 0, 0, 0])],
  ['bmp', new Uint8Array([66, 77, 26, ...Array<number>(23).fill(0)])],
] as const)('uses the %s signature', async (format, bytes) => {
  request.mockResolvedValue(Response.json({ pages: [{ markdown: '' }] }));
  await expect(mistralOcr(bytes, 'image', key, new AbortController().signal)).resolves.toBe('');
  expect(payload()).toMatchObject({
    document: {
      image_url: 'data:image/' + format + ';base64,' + btoa(String.fromCharCode(...bytes)),
    },
  });
});

test.each([
  [1, '0'],
  [2, '0-1'],
  [30, '0-29'],
  [31, '0-29'],
  [1000, '0-29'],
] as const)('asks only for existing PDF pages, up to 30 of %i', async (count, pages) => {
  vi.mocked(pdfPageCount).mockResolvedValue(count);
  request.mockResolvedValue(Response.json({ pages: [{ markdown: 'Boarding pass' }] }));
  await expect(mistralOcr(pdf, 'pdf', key, new AbortController().signal)).resolves.toBe(
    'Boarding pass'
  );
  expect(payload()).toEqual({
    model: 'mistral-ocr-latest',
    document: {
      type: 'document_url',
      document_url: 'data:application/pdf;base64,' + btoa('%PDF-1.7\n%%EOF'),
    },
    pages,
    include_image_base64: false,
  });
});

test('only page markdown becomes searchable, preserving the order and local text limit', async () => {
  vi.mocked(pdfPageCount).mockResolvedValue(3);
  request.mockResolvedValue(
    Response.json({
      pages: [
        { index: 0, markdown: ' # Tickets ', images: [{ image_base64: 'private' }] },
        { index: 1, markdown: ' ' },
        { index: 2, markdown: 'Train ' + 'x'.repeat(TEXT_LIMIT) },
      ],
    })
  );
  const text = await mistralOcr(pdf, 'pdf', key, new AbortController().signal);
  expect(text).toHaveLength(TEXT_LIMIT);
  expect(text.startsWith('# Tickets\n\nTrain x')).toBe(true);
});

test('rejects unusable keys before reading or sending private content', async () => {
  for (const token of ['', '  ', 'header\r\nvalue']) {
    await expect(mistralOcr(pdf, 'pdf', token, new AbortController().signal)).rejects.toMatchObject(
      { code: 'auth' }
    );
  }
  expect(request).not.toHaveBeenCalled();
  expect(pdfPageCount).not.toHaveBeenCalled();
});

test('rejects unknown, mismatched and oversized files without sending anything', async () => {
  const large = new Uint8Array(BYTE_LIMIT + 1);
  large.set(png);
  for (const file of [
    new Uint8Array(),
    png.subarray(0, 5),
    pdf,
    encode('GIFting'),
    encode('<svg/>'),
    encode('https://example.org/a.png'),
    large,
  ])
    await expect(
      mistralOcr(file, 'image', key, new AbortController().signal)
    ).rejects.toMatchObject({ code: 'invalid' });
  for (const file of [png, encode('%PDF-no'), large])
    await expect(mistralOcr(file, 'pdf', key, new AbortController().signal)).rejects.toMatchObject({
      code: 'invalid',
    });
  expect(request).not.toHaveBeenCalled();
  expect(pdfPageCount).not.toHaveBeenCalled();
});

test('rejects unreadable PDFs and documents above the upstream page limit locally', async () => {
  vi.mocked(pdfPageCount)
    .mockRejectedValueOnce(new Error('unreadable'))
    .mockResolvedValueOnce(0)
    .mockResolvedValueOnce(1001);
  for (let i = 0; i < 3; i++)
    await expect(mistralOcr(pdf, 'pdf', key, new AbortController().signal)).rejects.toMatchObject({
      code: 'invalid',
    });
  expect(request).not.toHaveBeenCalled();
});

test.each([
  [400, 'invalid'],
  [401, 'auth'],
  [403, 'auth'],
  [408, 'network'],
  [413, 'invalid'],
  [415, 'invalid'],
  [422, 'invalid'],
  [429, 'rateLimited'],
  [500, 'service'],
  [503, 'service'],
] as const)(
  'HTTP %i is reported without leaking the response or retrying',
  async (status, code) => {
    request.mockResolvedValue(Response.json({ message: 'private ' + key }, { status }));
    const failure: unknown = await image().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(MistralOcrError);
    expect(failure).toMatchObject({ code, message: code });
    expect(request).toHaveBeenCalledOnce();
  }
);

test('reports malformed responses as a service failure, without partially indexing them', async () => {
  for (const value of [
    null,
    {},
    { pages: [] },
    { pages: [{ markdown: 'text' }, null] },
    { pages: [{ markdown: 42 }] },
    { pages: Array.from({ length: 31 }, () => ({ markdown: 'extra page' })) },
  ]) {
    request.mockResolvedValueOnce(Response.json(value));
    await expect(image()).rejects.toMatchObject({ code: 'service' });
  }
  request.mockResolvedValueOnce(new Response('unparseable ' + key));
  await expect(image()).rejects.toMatchObject({ code: 'service', message: 'service' });
});

test('does not forward transport errors or retry them', async () => {
  request.mockRejectedValue(new TypeError('secret ' + key));
  await expect(image()).rejects.toMatchObject({ code: 'network', message: 'network' });
  expect(request).toHaveBeenCalledOnce();
});

test('a cancellation before the call or while preparing the payload prevents every upload', async () => {
  const controller = new AbortController();
  const pending = image(controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await expect(image(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  const parsing = new AbortController();
  vi.mocked(pdfPageCount).mockImplementation(() => {
    parsing.abort();
    return Promise.resolve(12);
  });
  await expect(mistralOcr(pdf, 'pdf', key, parsing.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(request).not.toHaveBeenCalled();
});

function stalledUpload() {
  request.mockImplementation(
    (_, options) =>
      new Promise((_, reject) => {
        options?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })
  );
}

test('permission is checked again after asynchronous PDF inspection, before any private upload', async () => {
  let allowed = true;
  const canSend = vi.fn(() => allowed);
  vi.mocked(pdfPageCount).mockResolvedValue(3);
  const pending = mistralOcr(pdf, 'pdf', key, new AbortController().signal, canSend);
  expect(pdfPageCount).toHaveBeenCalledOnce();
  allowed = false;
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(canSend).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
});

test('an image also needs current permission immediately before sending', async () => {
  const pending = mistralOcr(png, 'image', key, new AbortController().signal, () => false);
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(request).not.toHaveBeenCalled();
});

test('cancelling an active upload stops fetch and releases its timeout', async () => {
  vi.useFakeTimers();
  stalledUpload();
  const controller = new AbortController();
  const pending = image(controller.signal);
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledOnce();
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(vi.getTimerCount()).toBe(0);
});

test('a late successful response is discarded after cancellation', async () => {
  const controller = new AbortController();
  request.mockImplementation(() => {
    controller.abort();
    return Promise.resolve(Response.json({ pages: [{ markdown: 'late result' }] }));
  });
  await expect(image(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(request).toHaveBeenCalledOnce();
});

test('the request times out with a network error, without a second attempt', async () => {
  vi.useFakeTimers();
  stalledUpload();
  const failure = expect(image()).rejects.toMatchObject({ code: 'network' });
  await vi.advanceTimersByTimeAsync(90001);
  await failure;
  expect(request).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
