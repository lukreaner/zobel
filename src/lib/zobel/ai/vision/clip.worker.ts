import { Tokenizer } from '@huggingface/tokenizers';
import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { modelFile, type Encoder } from './models';

env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
env.wasm.numThreads = 1;
env.wasm.proxy = false;
let session: InferenceSession | undefined;
let tokenizer: Tokenizer | undefined;
let projection: Float32Array | undefined;
let loaded: Encoder | undefined;

async function prepare(kind: Encoder) {
  if (session && loaded === kind) return session;
  await session?.release();
  session = undefined;
  tokenizer = undefined;
  projection = undefined;
  if (kind === 'text') {
    const decoder = new TextDecoder();
    tokenizer = new Tokenizer(
      JSON.parse(decoder.decode(await modelFile('tokenizer'))),
      JSON.parse(decoder.decode(await modelFile('config')))
    );
    const weights = await modelFile('projection');
    // Pinned safetensors file has one little-endian F32 matrix [512,768].
    const start = 8 + Number(new DataView(weights).getBigUint64(0, true));
    projection = new Float32Array(weights, start, 512 * 768);
  }
  session = await InferenceSession.create(await modelFile(kind), {
    executionProviders: ['wasm'],
    enableCpuMemArena: false,
  });
  loaded = kind;
  return session;
}

async function encodeText(text: string) {
  const model = await prepare('text');
  if (!tokenizer || !projection) throw new Error('Missing tokenizer');
  const ids = tokenizer.encode(text.slice(0, 512)).ids;
  if (ids.length > 128) ids.splice(127, ids.length - 128);
  const dims = [1, ids.length];
  const output = await model.run({
    input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), dims),
    attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), dims),
  });
  const hidden = output.last_hidden_state.data as Float32Array;
  const pooled = new Float32Array(768);
  for (let i = 0; i < hidden.length; i++) pooled[i % 768] += hidden[i] / ids.length;
  const vector = new Float32Array(512);
  for (let row = 0; row < 512; row++) {
    let sum = 0;
    for (let i = 0; i < 768; i++) sum += pooled[i] * projection[row * 768 + i];
    vector[row] = sum;
  }
  return vector;
}

const means = [0.48145466, 0.4578275, 0.40821073];
const deviations = [0.26862954, 0.26130258, 0.27577711];
async function encodeImage(bytes: Uint8Array<ArrayBuffer>) {
  // A corrupt or unsupported file must not be mistaken for a broken inference session.
  const bitmap = await createImageBitmap(new Blob([bytes])).catch(() => null);
  if (!bitmap) return null;
  const canvas = new OffscreenCanvas(224, 224);
  const ctx = canvas.getContext('2d');
  try {
    if (!ctx) throw new Error('Missing canvas');
    const size = Math.min(bitmap.width, bitmap.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      224,
      224
    );
  } finally {
    bitmap.close();
  }
  const rgba = ctx.getImageData(0, 0, 224, 224).data;
  const plane = 224 * 224;
  const input = new Float32Array(3 * plane);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < plane; i++)
      input[plane * c + i] = (rgba[4 * i + c] / 255 - means[c]) / deviations[c];
  }
  const model = await prepare('image');
  const output = await model.run({ pixel_values: new Tensor('float32', input, [1, 3, 224, 224]) });
  return output.image_embeds.data as Float32Array;
}

// The client dispatches one job at a time. Nothing from a chat leaves this worker.
self.onmessage = async ({ data }: MessageEvent<string | Uint8Array<ArrayBuffer>>) => {
  try {
    const vector = typeof data === 'string' ? await encodeText(data) : await encodeImage(data);
    if (!vector) {
      self.postMessage(null);
      return;
    }
    const norm = Math.hypot(...vector);
    if (!Number.isFinite(norm) || !norm || vector.length !== 512)
      throw new Error('Invalid CLIP result');
    self.postMessage(vector.map((x) => x / norm));
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.name : 'Inference failed' });
  }
};
