/**
 * The language models of Firefox's translator, one for each direction to and from English, from
 * the catalogue Firefox itself uses (Mozilla's Remote Settings, MPL-2.0). The catalogue names
 * each file's size and SHA-256; a file only counts once it matches. They are downloaded when
 * the reader says so, and kept in IndexedDB.
 */
import { openDB, type DBSchema } from 'idb';

import { isRecord } from '#lib/guards.js';

const CATALOGUE =
  'https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models/records';
const FILES = 'https://firefox-settings-attachments.cdn.mozilla.net/';
const HUB = 'en';

type FileKind = 'model' | 'lex' | 'vocab' | 'srcvocab' | 'trgvocab';
const KINDS: readonly string[] = ['model', 'lex', 'vocab', 'srcvocab', 'trgvocab'];

export interface ModelFile {
  kind: FileKind;
  location: string;
  size: number;
  hash: string;
}

/** One direction, such as `tr-en`. */
export interface Direction {
  key: string;
  files: ModelFile[];
  size: number;
}

/** Zobel's codes are ISO 639-1; the catalogue is finer for these. */
const CATALOGUE_CODES: Record<string, string> = { no: 'nb', zh: 'zh-Hans' };
const codeOf = (language: string): string => CATALOGUE_CODES[language] ?? language;

function versionOf(version: string): number[] {
  return version.split('.').map((part) => Number.parseInt(part, 10) || 0);
}

function newer(left: string, right: string): boolean {
  const [a, b] = [versionOf(left), versionOf(right)];
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** Reads the catalogue: the newest released files of each direction that has all it needs. */
export function readCatalogue(content: unknown): Map<string, Direction> {
  const records = isRecord(content) && Array.isArray(content.data) ? content.data : [];
  const found = new Map<string, Map<FileKind, ModelFile & { version: string }>>();
  for (const record of records as unknown[]) {
    if (!isRecord(record) || !isRecord(record.attachment)) continue;
    // With a filter the file is for some of Firefox's test versions only.
    if (record.filter_expression) continue;
    const { fromLang, toLang, fileType, version, attachment } = record;
    if (typeof fromLang !== 'string' || typeof toLang !== 'string') continue;
    if (typeof fileType !== 'string' || !KINDS.includes(fileType)) continue;
    if (typeof version !== 'string') continue;
    const { location, size, hash } = attachment;
    if (typeof location !== 'string' || typeof size !== 'number' || size <= 0) continue;
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) continue;
    const kind = fileType as FileKind;
    const key = `${fromLang}-${toLang}`;
    const files = found.get(key) ?? new Map<FileKind, ModelFile & { version: string }>();
    const known = files.get(kind);
    if (!known || newer(version, known.version)) {
      files.set(kind, { kind, location, size, hash, version });
    }
    found.set(key, files);
  }
  const directions = new Map<string, Direction>();
  for (const [key, files] of found) {
    const complete =
      files.has('model') &&
      files.has('lex') &&
      (files.has('vocab') || (files.has('srcvocab') && files.has('trgvocab')));
    if (!complete) continue;
    const list = [...files.values()].map(({ version: _version, ...file }) => file);
    directions.set(key, {
      key,
      files: list,
      size: list.reduce((total, file) => total + file.size, 0),
    });
  }
  return directions;
}

/** The directions a translation takes: straight, or by way of English. */
export function routeFor(from: string, to: string): string[] {
  const [source, target] = [codeOf(from), codeOf(to)];
  if (source === target) return [];
  if (source === HUB || target === HUB) return [`${source}-${target}`];
  return [`${source}-${HUB}`, `${HUB}-${target}`];
}

interface Models extends DBSchema {
  files: { key: string; value: Blob };
  directions: { key: string; value: Direction };
}
function connect() {
  return openDB<Models>('zobel-translate-models', 1, {
    upgrade(db) {
      db.createObjectStore('files');
      db.createObjectStore('directions');
    },
  });
}
let connection: ReturnType<typeof connect> | undefined;
const storage = () => (connection ??= connect());

export async function installedDirections(): Promise<Direction[]> {
  return (await storage()).getAll('directions');
}

export async function removeDirection(key: string): Promise<void> {
  const db = await storage();
  const gone = await db.get('directions', key);
  if (!gone) return;
  await db.delete('directions', key);
  const kept = (await db.getAll('directions')).flatMap(({ files }) => files.map((f) => f.hash));
  for (const { hash } of gone.files) if (!kept.includes(hash)) await db.delete('files', hash);
}

export interface DirectionFiles {
  model: ArrayBuffer;
  lex: ArrayBuffer;
  vocabs: ArrayBuffer[];
}

export async function directionFiles(key: string): Promise<DirectionFiles> {
  const db = await storage();
  const direction = await db.get('directions', key);
  const read = async (kind: FileKind): Promise<ArrayBuffer | null> => {
    const file = direction?.files.find((entry) => entry.kind === kind);
    const blob = file && (await db.get('files', file.hash));
    return blob ? blob.arrayBuffer() : null;
  };
  const [model, lex, vocab, source, target] = await Promise.all(
    (['model', 'lex', 'vocab', 'srcvocab', 'trgvocab'] as const).map(read)
  );
  const vocabs = vocab ? [vocab] : source && target ? [source, target] : [];
  if (!model || !lex || vocabs.length === 0) throw new Error(`Incomplete model ${key}`);
  return { model, lex, vocabs };
}

const plain = {
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
} as const satisfies RequestInit;

let catalogue: Promise<Map<string, Direction>> | undefined;

/** Asked for only when something is to be downloaded, and once a session. */
export function fetchCatalogue(): Promise<Map<string, Direction>> {
  catalogue ??= fetch(CATALOGUE, plain)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Catalogue ${String(response.status)}`);
      return readCatalogue(await response.json());
    })
    .catch((error: unknown) => {
      catalogue = undefined;
      throw error;
    });
  return catalogue;
}

export async function verified(bytes: Uint8Array<ArrayBuffer>, file: ModelFile): Promise<boolean> {
  if (bytes.length !== file.size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') === file.hash;
}

export async function downloadDirections(
  directions: readonly Direction[],
  signal: AbortSignal,
  progress: (percent: number) => void
): Promise<void> {
  const db = await storage();
  const total = directions.reduce((sum, direction) => sum + direction.size, 0);
  let done = 0;
  for (const direction of directions) {
    for (const file of direction.files) {
      signal.throwIfAborted();
      if ((await db.count('files', file.hash)) === 0) {
        const response = await fetch(`${FILES}${file.location}`, {
          ...plain,
          signal,
          cache: 'no-store',
        });
        if (!response.ok || !response.body) throw new Error(`Model ${String(response.status)}`);
        const bytes = new Uint8Array(file.size);
        const reader = response.body.getReader();
        let offset = 0;
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          if (offset + chunk.value.length > file.size) {
            await reader.cancel();
            throw new Error('Model larger than announced');
          }
          bytes.set(chunk.value, offset);
          offset += chunk.value.length;
          progress(Math.floor(((done + offset) * 100) / total));
        }
        if (offset !== file.size || !(await verified(bytes, file))) {
          throw new Error('Model does not match its checksum');
        }
        signal.throwIfAborted();
        await db.put('files', new Blob([bytes]), file.hash);
      }
      done += file.size;
      progress(Math.floor((done * 100) / total));
    }
    await db.put('directions', direction, direction.key);
  }
}
