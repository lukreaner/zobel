/**
 * Which threads the reader has read, and up to when, kept by Zobel itself.
 *
 * Matrix keeps a read receipt per thread (spec v1.4, MSC3771), and Sable sends one when a thread
 * is read. Some homeservers keep only one receipt per chat and drop the thread it belongs to:
 * Continuwuity does (checked against 26.9.4), and so, it seems, do other servers of the Conduit
 * family. Reading one thread then takes back the receipt of the thread read before it, and once
 * the app starts again, that thread shows as unread in the chat list, though nothing happened in
 * it for days.
 *
 * So the time of the newest message read in each thread is kept here as well, on the device and
 * in the account's data for the reader's other devices, and a thread counts as read up to then
 * whatever the server says. Threads quiet for longer than the chat list shows them are dropped.
 */
import { SvelteMap } from 'svelte/reactivity';

import { readJson, writeJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';

const STORAGE_KEY = 'zobel-thread-reads';
const DOCUMENT_VERSION = 1;
export const THREAD_READS_ACCOUNT_DATA_TYPE = 'io.github.lukreaner.zobel.thread_reads';

/** Longer than the chat list shows a quiet thread (`THREAD_ACTIVITY_WINDOW`, a week). */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

type Reads = Record<string, number>;

function key(roomId: string, rootId: string): string {
  return `${roomId} ${rootId}`;
}

/** Reads `{ "<room> <root>": timestamp }`, without what is too old or not a time. */
export function parseThreadReads(value: unknown, now = Date.now()): [string, number][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
  return Object.entries(value).filter(
    (entry): entry is [string, number] =>
      entry[0].includes(' ') &&
      typeof entry[1] === 'number' &&
      Number.isFinite(entry[1]) &&
      entry[1] > now - KEEP_MS
  );
}

const reads = new SvelteMap<string, number>(readJson(STORAGE_KEY, parseThreadReads, []));

function persist(): void {
  writeJson(STORAGE_KEY, Object.fromEntries(reads), '[zobel] thread reads not stored');
}

/** The thread was read up to a message sent at `timestamp`. */
export function noteThreadRead(roomId: string, rootId: string, timestamp: number): void {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return;
  const id = key(roomId, rootId);
  if ((reads.get(id) ?? 0) >= timestamp) return;
  reads.set(id, timestamp);
  const cutoff = Date.now() - KEEP_MS;
  for (const [entry, at] of reads) if (at <= cutoff) reads.delete(entry);
  persist();
}

/** Up to when the reader has read this thread, as far as Zobel knows; 0 if not at all. */
export function threadReadUntil(roomId: string | null | undefined, rootId: string): number {
  return roomId ? (reads.get(key(roomId, rootId)) ?? 0) : 0;
}

/** Whether the thread's newest message, sent at `activity`, has been read. */
export function threadReadSince(
  roomId: string | null | undefined,
  rootId: string,
  activity: number
): boolean {
  return activity > 0 && threadReadUntil(roomId, rootId) >= activity;
}

/** The later time of each thread wins: a thread read on one device is read on all. */
export function mergeThreadReads(...sides: unknown[]): Reads {
  const merged: Reads = {};
  for (const side of sides) {
    const body = typeof side === 'object' && side !== null ? (side as { reads?: unknown }) : {};
    for (const [id, at] of parseThreadReads(body.reads)) {
      merged[id] = Math.max(merged[id] ?? 0, at);
    }
  }
  return merged;
}

/** Carries the read threads to the reader's other devices. */
export const threadReadsDocument: SyncedDocument = {
  eventType: THREAD_READS_ACCOUNT_DATA_TYPE,
  sealed: true,
  debounceMs: 5000,

  snapshot: () => ({ content: { v: DOCUMENT_VERSION, reads: Object.fromEntries(reads) } }),

  adopt(content) {
    const body =
      typeof content === 'object' && content !== null && !Array.isArray(content)
        ? (content as { v?: unknown })
        : null;
    // Nothing usable on the account yet: what is read here gets uploaded.
    if (body?.v !== DOCUMENT_VERSION) return reads.size === 0;
    const merged = mergeThreadReads(body, { reads: Object.fromEntries(reads) });
    let changed = false;
    for (const [id, at] of Object.entries(merged)) {
      if (reads.get(id) !== at) {
        reads.set(id, at);
        changed = true;
      }
    }
    if (changed) persist();
    return true;
  },

  merge: (base, local, remote) => ({
    v: DOCUMENT_VERSION,
    reads: mergeThreadReads(base, local, remote),
  }),
};
