import { Unzip, UnzipInflate } from 'fflate';

export const TEXT_LIMIT = 16000;
export const BYTE_LIMIT = 12 * 1024 * 1024;
type Format = 'pdf' | 'docx' | 'odt' | 'text';

export function documentFormat(filename: string, mime: string | null): Format | null {
  const name = filename.toLowerCase();
  const type = mime?.toLowerCase().split(';')[0];
  if (name.endsWith('.pdf') || type === 'application/pdf') return 'pdf';
  if (
    name.endsWith('.docx') ||
    type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )
    return 'docx';
  if (name.endsWith('.odt') || type === 'application/vnd.oasis.opendocument.text') return 'odt';
  if (/\.(txt|md|csv|tsv|log|json)$/u.test(name) || type === 'text/plain' || type === 'text/csv')
    return 'text';
  return null;
}

function readOffice(bytes: Uint8Array, format: 'docx' | 'odt') {
  const name = format === 'docx' ? 'word/document.xml' : 'content.xml';
  const limit = 2 * 1024 * 1024;
  const decoder = new TextDecoder();
  let size = 0;
  let xml = '';
  const state = { finished: false };
  const stream = new Unzip((file) => {
    if (file.name !== name || state.finished) return;
    if ((file.originalSize ?? 0) > limit) throw new Error('Large document');
    file.ondata = (error, chunk, last) => {
      if (error) throw error;
      size += chunk.length;
      if (size > limit) throw new Error('Large document');
      xml += decoder.decode(chunk, { stream: !last });
      state.finished = last;
    };
    file.start();
  });
  stream.register(UnzipInflate);
  // Limit inflated output even when a streaming archive omits its uncompressed size.
  for (let i = 0; i < bytes.length; i += 4096) {
    stream.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length);
    if (state.finished) break;
  }
  if (!state.finished || /<!DOCTYPE/iu.test(xml)) throw new Error('Invalid document');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML');
  return Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
    format === 'docx'
      ? Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join('')
      : p.textContent
  ).join(' ');
}

export async function readDocument(
  format: Format,
  bytes: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
  readImage?: (blob: Blob) => Promise<string>
) {
  signal.throwIfAborted();
  if (bytes.length > BYTE_LIMIT) throw new Error('Large document');
  if (format === 'text')
    return new TextDecoder('utf-8', { fatal: true })
      .decode(bytes.subarray(0, TEXT_LIMIT * 4), { stream: bytes.length > TEXT_LIMIT * 4 })
      .slice(0, TEXT_LIMIT);
  if (format !== 'pdf') return readOffice(bytes, format).slice(0, TEXT_LIMIT);

  return withPdf(bytes, signal, async (doc) => {
    let text = '';
    for (let n = 1; n <= Math.min(doc.numPages, 30) && text.length < TEXT_LIMIT; n++) {
      signal.throwIfAborted();
      const page = await doc.getPage(n);
      try {
        const { items } = await page.getTextContent();
        let body = items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .trim();
        if (!body && readImage && n <= 5) {
          const canvas = document.createElement('canvas');
          const dimensions = page.getViewport({ scale: 1 });
          const scale = 2000 / Math.max(dimensions.width, dimensions.height);
          const viewport = page.getViewport({ scale });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const blob = await new Promise<Blob | null>((resolve) => {
            canvas.toBlob(resolve);
          });
          if (blob) body = await readImage(blob);
        }
        text += body + ' ';
      } finally {
        page.cleanup();
      }
    }
    return text.slice(0, TEXT_LIMIT).trim();
  });
}

// Ask the cloud provider only for existing page indices, even on a short PDF.
export async function pdfPageCount(bytes: Uint8Array<ArrayBuffer>, signal: AbortSignal) {
  return withPdf(bytes, signal, (doc) => doc.numPages);
}

async function withPdf<T>(
  bytes: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
  read: (doc: import('pdfjs-dist/legacy/build/pdf.mjs').PDFDocumentProxy) => T | Promise<T>
): Promise<T> {
  signal.throwIfAborted();
  if (bytes.length > BYTE_LIMIT) throw new Error('Large document');
  const [pdf, { default: workerSrc }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = workerSrc;
  const task = pdf.getDocument({
    data: bytes.slice(),
    maxImageSize: 16000000,
    useWorkerFetch: false,
    verbosity: 0,
  });
  const cancel = () => void task.destroy().catch(() => undefined);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const doc = await task.promise;
    signal.throwIfAborted();
    return await read(doc);
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!signal.aborted) await task.destroy();
  }
}
