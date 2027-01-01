import TesseractCore from 'tesseract.js-core/tesseract-core.js';
import wasm from 'tesseract.js-core/tesseract-core.wasm?url';
import { languageFiles, type LocalModel } from './models';
import type { OcrProgress } from './recognize';

let reportProgress = false;
function report(step: OcrProgress) {
  if (reportProgress) self.postMessage(step);
}

async function initialize(model: LocalModel) {
  const core = await TesseractCore({
    locateFile: () => new URL(wasm, self.location.href).href,
    TesseractProgress: (percent) => {
      if (Number.isFinite(percent))
        report({ phase: 'readingImage', percent: Math.min(100, Math.max(0, Math.round(percent))) });
    },
    printErr: () => {},
  });
  const api = new core.TessBaseAPI();
  const files = await languageFiles(model);
  for (const { name, bytes } of files) core.FS.writeFile(name, bytes);
  // OEM 0 is the legacy pattern matcher. OEM 1 only loads LSTM weights.
  if (api.Init('.', 'deu+eng', model === 'classic' ? 0 : 1) !== 0)
    throw new Error('Unable to load OCR model');
  for (const { name } of files) core.FS.unlink(name);
  api.SetPageSegMode(11); // Sparse text such as photos of signs and screenshots.
  return { core, api };
}

// Flatten alpha and cap the raster before passing it to the WASM decoder.
async function raster(blob: Blob) {
  const image = await createImageBitmap(blob);
  try {
    const scale = Math.min(2, 2400 / Math.max(image.width, image.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale))
    );
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  } finally {
    image.close();
  }
}

let engine: Awaited<ReturnType<typeof initialize>> | undefined;

// A worker belongs to one scan and one model. Only one job is in flight.
self.onmessage = async ({
  data,
}: MessageEvent<{ model: LocalModel; blob: Blob; reportProgress: boolean }>) => {
  reportProgress = data.reportProgress;
  try {
    engine ??= await initialize(data.model);
    const { core, api } = engine;
    report({ phase: 'preparingImage' });
    core.FS.writeFile('/input', await raster(data.blob));
    try {
      if (api.SetImageFile() !== 0) throw new Error('Invalid image');
      report({ phase: 'readingImage', percent: null });
      self.postMessage(api.GetUTF8Text().trim());
    } finally {
      api.Clear();
      core.FS.unlink('/input');
    }
  } catch {
    self.postMessage(engine ? null : false);
  }
};
