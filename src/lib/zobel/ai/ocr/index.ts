import type { CoreClient } from '#lib/core/client.svelte.js';
import { isRecord } from '#lib/guards.js';
import { TEXT_LIMIT } from './documents';
import { models, type Model } from './models';

export const OCR_EVENT = 'io.github.lukreaner.zobel.ocr.v1';
export const LOCAL_LIMIT = 2000;
export const SYNC_LIMITS = [40, 100, 250, 500];
export type Engine = Model | 'text';
export type Entry = { text: string; at: number; time: number; model: Engine };
type Pair = [string, Entry];
type Snapshot = {
  owner: string;
  clearedAt: number;
  limit: number;
  updated: number;
  entries: Pair[];
};
export type Records = Omit<Snapshot, 'owner' | 'entries'> & { index: Map<string, Entry> };

function stamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function unpack(owner: string, value: unknown): Records {
  const index = new Map<string, Entry>();
  if (value === null) return { index, clearedAt: 0, limit: SYNC_LIMITS[0], updated: 0 };
  if (
    !isRecord(value) ||
    value.owner !== owner ||
    !stamp(value.clearedAt) ||
    !stamp(value.updated) ||
    !stamp(value.limit) ||
    !SYNC_LIMITS.includes(value.limit) ||
    !Array.isArray(value.entries) ||
    value.entries.length > LOCAL_LIMIT
  )
    throw new Error('Invalid OCR index');
  for (const pair of value.entries) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Invalid OCR entry');
    const [key, row] = pair as unknown[];
    if (
      typeof key !== 'string' ||
      !/^[a-zA-Z0-9+/]{43}=$/u.test(key) ||
      index.has(key) ||
      !isRecord(row) ||
      !stamp(row.at) ||
      row.at <= value.clearedAt ||
      !stamp(row.time) ||
      typeof row.text !== 'string' ||
      row.text.length > TEXT_LIMIT ||
      (row.model !== 'text' && !models.some((model) => row.model === model))
    )
      throw new Error('Invalid OCR record');
    index.set(key, { text: row.text, at: row.at, time: row.time, model: row.model as Engine });
  }
  return { index, clearedAt: value.clearedAt, limit: value.limit, updated: value.updated };
}

function sorted(records: Records) {
  return [...records.index].sort(
    ([a, x], [b, y]) => y.time - x.time || y.at - x.at || (a < b ? -1 : a > b ? 1 : 0)
  );
}

export function trim(records: Records) {
  if (records.index.size > LOCAL_LIMIT) {
    for (const [id] of sorted(records).slice(LOCAL_LIMIT)) records.index.delete(id);
  }
}

// Only hashed media references, extracted text and version information are synced.
// Empty results are useful locally to avoid downloading photos over and over.
export function snapshot(owner: string, records: Records, local = false) {
  const { clearedAt, limit, updated } = records;
  const content: Snapshot = { owner, clearedAt, limit, updated, entries: [] };
  let limited = false;
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(content)).length;
  for (const pair of sorted(records).slice(0, LOCAL_LIMIT)) {
    if (!local) {
      if (!pair[1].text) continue;
      const size = encoder.encode(JSON.stringify(pair)).length + 1;
      if (bytes + size > limit * 1000) {
        limited = true;
        continue;
      }
      bytes += size;
    }
    content.entries.push(pair);
  }
  return { content, limited };
}

export function merge(local: Records, remote: Records) {
  if (
    remote.updated > local.updated ||
    (remote.updated === local.updated && remote.limit > local.limit)
  ) {
    local.updated = remote.updated;
    local.limit = remote.limit;
  }
  local.clearedAt = Math.max(remote.clearedAt, local.clearedAt);
  for (const [id, row] of local.index) {
    if (row.at <= local.clearedAt) local.index.delete(id);
  }
  for (const [id, row] of remote.index) {
    const current = local.index.get(id);
    if (row.at <= local.clearedAt) continue;
    if (
      !current ||
      row.at > current.at ||
      (row.at === current.at && JSON.stringify(row) > JSON.stringify(current))
    )
      local.index.set(id, row);
  }
  trim(local);
}

export async function exchange(
  core: CoreClient,
  owner: string,
  records: Records,
  active: () => boolean,
  changed: () => void
) {
  const valid = () =>
    active() && core.session?.user_id === owner && core.encryption?.account_data_key;
  if (!valid()) return 'locked';
  const sealed = await core.rpc.account.sealedData({ event_type: OCR_EVENT });
  if (
    !valid() ||
    !sealed.can_seal ||
    sealed.state === 'locked' ||
    (sealed.state === 'plain' && sealed.content !== null)
  )
    return 'locked';
  const remote = unpack(owner, sealed.content);
  merge(records, remote);
  changed();
  const { content, limited } = snapshot(owner, records);
  if (valid() && JSON.stringify(content) !== JSON.stringify(snapshot(owner, remote).content)) {
    await core.rpc.account.setSealedData({ event_type: OCR_EVENT, content });
  }
  return limited ? 'limited' : 'idle';
}
