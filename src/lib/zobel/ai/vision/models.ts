import { openDB, type DBSchema } from 'idb';

// Paired CLIP encoders. Changing either model also requires a new index version.
const text =
  'https://huggingface.co/sentence-transformers/clip-ViT-B-32-multilingual-v1/resolve/58edf8cada9e398793dca955574a48cbb7f18be2';
const image =
  'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523';

export const files = {
  tokenizer: [
    text + '/tokenizer.json',
    1961847,
    '5b4e1a8171c81dfd666ae40265b9530c6e0b3d53923fe8ac493dcc84229adf81',
  ],
  config: [
    text + '/tokenizer_config.json',
    371,
    '8f66d0ad85be46afc77e0bbf48312cff326ddb9e7290926df96a8228d69a814e',
  ],
  projection: [
    text + '/2_Dense/model.safetensors',
    1572984,
    'd12568dc7300970a4d3dbb49068ad16cd89b99840b74b026f8e48071e9414f74',
  ],
  text: [
    text + '/onnx/model_quint8_avx2.onnx',
    135377779,
    'fbc8fbeaa5237d96bd1bf430057c70d34de8334a463e933a5faa305f6caeed9c',
  ],
  image: [
    image + '/onnx/vision_model_quantized.onnx',
    89117001,
    '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299',
  ],
} as const;
type FileId = keyof typeof files;
export type Encoder = 'text' | 'image';
const parts: Record<Encoder, FileId[]> = {
  text: ['tokenizer', 'config', 'projection', 'text'],
  image: ['image'],
};

export interface Models extends DBSchema {
  files: { key: string; value: Blob };
}
function connect() {
  return openDB<Models>('zobel-clip-models', 1, {
    upgrade(db) {
      db.createObjectStore('files');
    },
  });
}
let connection: ReturnType<typeof connect> | undefined;
function storage() {
  return (connection ??= connect());
}

export async function modelFile(id: FileId) {
  const bytes = await (await storage()).get('files', files[id][2]);
  if (!bytes) throw new Error('Missing model component');
  return bytes.arrayBuffer();
}

export async function installedModels() {
  const keys = await (await storage()).getAllKeys('files');
  return {
    text: parts.text.every((id) => keys.includes(files[id][2])),
    image: keys.includes(files.image[2]),
  };
}

export async function removeModels() {
  await (await storage()).clear('files');
}

export async function downloadModel(
  kind: Encoder,
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  return downloadFiles(
    await storage(),
    parts[kind].map((id) => files[id]),
    signal,
    progress
  );
}

export async function downloadFiles(
  db: Awaited<ReturnType<typeof storage>>,
  list: readonly (readonly [url: string, size: number, digest: string])[],
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  const total = list.reduce((n, part) => n + part[1], 0);
  let done = 0;
  for (const [url, size, digest] of list) {
    signal.throwIfAborted();
    if (await db.count('files', digest)) {
      done += size;
      continue;
    }
    const response = await fetch(url, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (!response.ok || !response.body) throw new Error('Unavailable model');
    const reader = response.body.getReader();
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.length > size) {
        await reader.cancel();
        throw new Error('Invalid model size');
      }
      bytes.set(chunk.value, offset);
      offset += chunk.value.length;
      progress(Math.floor(((done + offset) * 100) / total));
    }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (
      offset !== size ||
      Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== digest
    )
      throw new Error('Invalid model checksum');
    signal.throwIfAborted();
    await db.put('files', new Blob([bytes]), digest);
    done += size;
  }
}
