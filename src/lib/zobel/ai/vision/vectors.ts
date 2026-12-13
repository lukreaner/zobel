import { isRecord } from '#lib/guards.js';
import { bytesToBase64 } from '../errors.js';

export const IMAGE_EVENT = 'io.github.lukreaner.zobel.clip.v1';
export type Vector = { at: number; time: number; data: Int8Array };
export type Index = Map<string, Vector>;
export const SHARE_COUNTS = [50, 250, 500, 1000, 2500, 5000, 10000];
export const DEFAULT_SHARE = { count: 500, updated: 0 };
export type ShareLimit = typeof DEFAULT_SHARE;
export const MAX_LOCAL = 10000;
type Packed = [string, number, number, string];
type Document = { owner: string; clearedAt: number; share: ShareLimit; entries: Packed[] };

// Neither the event ID nor the media URL (which can include decryption keys)
// needs to leave the device. Match vectors only against the live local catalogue.
export async function pictureKey(
  room: string,
  event: string,
  position: number | null,
  source: string
) {
  const bytes = new TextEncoder().encode(JSON.stringify([room, event, position, source]));
  return bytesToBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

export function compress(vector: Float32Array) {
  let peak = 0;
  for (const n of vector) peak = Math.max(peak, Math.abs(n));
  if (!peak || !Number.isFinite(peak) || vector.length !== 512) throw new Error('Bad vector');
  return Int8Array.from(vector, (n) => Math.round((n * 127) / peak));
}

// Query embeddings are normalised by the worker.
export function similarity(query: Float32Array, vector: Int8Array) {
  let dot = 0,
    square = 0;
  for (let i = 0; i < vector.length; i++) {
    dot += query[i] * vector[i];
    square += vector[i] * vector[i];
  }
  return square ? dot / Math.sqrt(square) : 0;
}

export function newest(index: Index) {
  return Array.from(index).sort(
    ([a, x], [b, y]) => y.time - x.time || y.at - x.at || (a < b ? -1 : a > b ? 1 : 0)
  );
}

export function pack(
  owner: string,
  clearedAt: number,
  index: Index,
  share = DEFAULT_SHARE,
  limit = share.count
): Document {
  const entries: Packed[] = newest(index)
    .slice(0, limit)
    .map(([id, { at, time, data }]) => [
      id,
      at,
      time,
      bytesToBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
    ]);
  return { owner, clearedAt, share, entries };
}

export function unpack(owner: string, value: unknown, local = false) {
  const index: Index = new Map();
  if (value === null) return { index, clearedAt: 0, share: { ...DEFAULT_SHARE } };
  if (
    !isRecord(value) ||
    value.owner !== owner ||
    !Array.isArray(value.entries) ||
    !isRecord(value.share) ||
    typeof value.share.count !== 'number' ||
    !SHARE_COUNTS.includes(value.share.count) ||
    typeof value.share.updated !== 'number' ||
    !Number.isSafeInteger(value.share.updated) ||
    value.share.updated < 0 ||
    value.entries.length > (local ? MAX_LOCAL : value.share.count) ||
    typeof value.clearedAt !== 'number' ||
    !Number.isSafeInteger(value.clearedAt) ||
    value.clearedAt < 0
  )
    throw new Error('Invalid image index');
  for (const row of value.entries) {
    if (!Array.isArray(row) || row.length !== 4) throw new Error('Invalid image entry');
    const [id, at, time, encoded] = row as unknown[];
    if (
      typeof id !== 'string' ||
      !/^[a-zA-Z0-9+/]{43}=$/.test(id) ||
      index.has(id) ||
      typeof at !== 'number' ||
      !Number.isSafeInteger(at) ||
      at <= value.clearedAt ||
      typeof time !== 'number' ||
      !Number.isSafeInteger(time) ||
      time < 0 ||
      typeof encoded !== 'string' ||
      encoded.length !== 684
    )
      throw new Error('Invalid image entry');
    const data = Int8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    if (data.length !== 512) throw new Error('Invalid image dimension');
    index.set(id, { at, time, data });
  }
  return {
    index,
    clearedAt: value.clearedAt,
    share: { count: value.share.count, updated: value.share.updated },
  };
}

export function merge(index: Index, remote: Index, clearedAt: number) {
  let changed = false;
  for (const [id, value] of index)
    if (value.at <= clearedAt) {
      index.delete(id);
      changed = true;
    }
  for (const [id, value] of remote) {
    if (value.at > Math.max(clearedAt, index.get(id)?.at ?? 0)) {
      index.set(id, value);
      changed = true;
    }
  }
  if (index.size > MAX_LOCAL) for (const [id] of newest(index).slice(MAX_LOCAL)) index.delete(id);
  return changed;
}
