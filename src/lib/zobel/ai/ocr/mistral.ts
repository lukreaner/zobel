import { isRecord } from '#lib/guards.js';
import { imageMime } from '#lib/media-signatures.js';
import { bytesToBase64 } from '../errors.js';
import { PROVIDERS } from '../providers.js';
import { BYTE_LIMIT, pdfPageCount, TEXT_LIMIT } from './documents';

type Code = 'auth' | 'rateLimited' | 'network' | 'invalid' | 'service';
type Bytes = Uint8Array<ArrayBuffer>;

export class MistralOcrError extends Error {
  constructor(readonly code: Code) {
    super(code);
    this.name = 'MistralOcrError';
  }
}

const endpoint = PROVIDERS.mistral.baseUrl + '/ocr';
const TIMEOUT_MS = 90000;
const rasterTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/heic']);

// Only send supported raster formats. Never trust a message's filename, MIME or URL.
function rasterMime(bytes: Bytes) {
  const mime = imageMime(bytes);
  if (mime === 'image/gif') {
    const header = String.fromCharCode(...bytes.subarray(0, 6));
    if (header === 'GIF87a' || header === 'GIF89a') return mime;
  } else if (mime && rasterTypes.has(mime)) return mime;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 8) {
    const tiff = header.getUint32(0);
    if (tiff === 0x49492a00 || tiff === 0x4d4d002a) return 'image/tiff';
  }
  if (
    bytes.length >= 26 &&
    header.getUint16(0) === 0x424d &&
    header.getUint32(2, true) === bytes.length
  )
    return 'image/bmp';
  throw new MistralOcrError('invalid');
}

async function input(bytes: Bytes, kind: 'image' | 'pdf', signal: AbortSignal) {
  if (!bytes.length || bytes.length > BYTE_LIMIT) throw new MistralOcrError('invalid');
  if (kind === 'image') {
    const image_url = 'data:' + rasterMime(bytes) + ';base64,' + bytesToBase64(bytes);
    return { document: { type: 'image_url', image_url } };
  }
  if (!/^%PDF-[12]\.\d(?:\s|$)/u.test(String.fromCharCode(...bytes.subarray(0, 9))))
    throw new MistralOcrError('invalid');

  // Mistral limits the whole PDF to 1,000 pages even if only a subset is requested.
  const count = await pdfPageCount(bytes, signal).catch(() => {
    throw new MistralOcrError('invalid');
  });
  signal.throwIfAborted();
  if (!Number.isSafeInteger(count) || count < 1 || count > 1000)
    throw new MistralOcrError('invalid');
  return {
    document: {
      type: 'document_url',
      document_url: 'data:application/pdf;base64,' + bytesToBase64(bytes),
    },
    pages: count === 1 ? '0' : '0-' + String(Math.min(30, count) - 1),
  };
}

function statusCode(status: number): Code {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rateLimited';
  if (status === 408) return 'network';
  if ([400, 413, 415, 422].includes(status)) return 'invalid';
  return 'service';
}

function markdown(body: unknown) {
  if (!isRecord(body) || !Array.isArray(body.pages) || !body.pages.length || body.pages.length > 30)
    throw new MistralOcrError('service');
  const pages = body.pages.map((page: unknown) => {
    if (!isRecord(page) || typeof page.markdown !== 'string') throw new MistralOcrError('service');
    return page.markdown.trim();
  });
  return pages.filter(Boolean).join('\n\n').slice(0, TEXT_LIMIT);
}

/** One explicit request. Never retry a potentially billable OCR operation. */
export async function mistralOcr(
  bytes: Bytes,
  kind: 'image' | 'pdf',
  key: string,
  signal: AbortSignal,
  canSend: () => boolean = () => true
): Promise<string> {
  signal.throwIfAborted();
  const token = key.trim();
  if (!/^[!-~]+$/u.test(token)) throw new MistralOcrError('auth');
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  const timeout = setTimeout(abort, TIMEOUT_MS);
  signal.addEventListener('abort', abort, { once: true });
  try {
    const media = await input(bytes, kind, controller.signal);
    controller.signal.throwIfAborted();
    // The active account, key or room visibility can change while inspecting a PDF.
    if (!canSend()) throw new DOMException('OCR permission changed', 'AbortError');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
      body: JSON.stringify({ model: 'mistral-ocr-latest', include_image_base64: false, ...media }),
    });
    if (!response.ok) throw new MistralOcrError(statusCode(response.status));
    const body: unknown = await response.json();
    controller.signal.throwIfAborted();
    return markdown(body);
  } catch (error) {
    signal.throwIfAborted();
    // Discard provider and transport error text. Both may contain private input.
    if (controller.signal.aborted) throw new MistralOcrError('network');
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (error instanceof MistralOcrError) throw error;
    throw new MistralOcrError(error instanceof SyntaxError ? 'service' : 'network');
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
