/**
 * What a deleted message said. Sable can show it only when the server hands it out again
 * (MSC2815), which servers allow moderators at most, and never in a direct chat. Zobel keeps a
 * copy of the messages a chat showed on this device instead, for 30 days, and Sable's "View
 * content" on a deleted message shows that copy (`message-action-controller.svelte.ts`).
 *
 * Only messages this device had on screen before they were deleted can come back, and the copy
 * never leaves the device. The setting `keepDeletedMessages` switches it off, which also throws
 * every copy away.
 */
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { SvelteSet } from 'svelte/reactivity';

import type { TimelineItemContentView, TimelineItemView } from '#src/generated/protocol';
import { preferences } from '#lib/settings/preferences.svelte.js';

const DATABASE = 'zobel-kept-messages';
const STORE = 'messages';
const DAY_MS = 86_400_000;
export const KEEP_MS = 30 * DAY_MS;
export const MOST_KEPT = 20_000;
/** How long new messages wait, so that keeping them never costs a frame while scrolling. */
const QUIET_MS = 1_000;

/** Kinds of content worth bringing back: what people send, not what happens in a room. */
const KEPT_KINDS = new Set<TimelineItemContentView['kind']>([
  'message',
  'image',
  'video',
  'sticker',
  'gallery',
  'file',
  'audio',
  'location',
  'poll',
]);

interface Kept {
  key: string;
  timestamp: number;
  content: TimelineItemContentView;
}

const keyOf = (roomId: string, eventId: string): string => `${roomId}\u0000${eventId}`;

/** The messages with a copy, known without waiting for the database. */
const keys = new SvelteSet<string>();
/** Items already looked at: the timeline keeps an item's object until it changes. */
let looked = new WeakSet<object>();
// Nothing shows these: a plain Map, not reactive.
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- only the writer reads it
const waiting = new Map<string, Kept>();
let flush: ReturnType<typeof setTimeout> | undefined;
let opened: Promise<IDBPDatabase | null> | null = null;

function database(): Promise<IDBPDatabase | null> {
  opened ??= (async () => {
    if (typeof indexedDB === 'undefined') return null;
    try {
      // Version 2: a database that something opened before Zobel created its store gets it now.
      const db = await openDB(DATABASE, 2, {
        upgrade(upgrade) {
          if (upgrade.objectStoreNames.contains(STORE)) return;
          upgrade
            .createObjectStore(STORE, { keyPath: 'key' })
            .createIndex('timestamp', 'timestamp');
        },
      });
      await prune(db, Date.now());
      for (const key of await db.getAllKeys(STORE)) keys.add(String(key));
      return db;
    } catch (error) {
      console.debug('[zobel] kept messages unavailable', error);
      return null;
    }
  })();
  return opened;
}

/** Drops copies older than 30 days, and the oldest beyond the most kept. */
async function prune(db: IDBPDatabase, now: number): Promise<void> {
  const transaction = db.transaction(STORE, 'readwrite');
  const byTime = transaction.store.index('timestamp');
  let cursor = await byTime.openCursor(IDBKeyRange.upperBound(now - KEEP_MS));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  let surplus = (await transaction.store.count()) - MOST_KEPT;
  cursor = surplus > 0 ? await byTime.openCursor() : null;
  while (cursor && surplus > 0) {
    await cursor.delete();
    surplus -= 1;
    cursor = await cursor.continue();
  }
  await transaction.done;
}

/** Whether a timeline item is a message worth a copy, now. */
export function keepable(item: TimelineItemView, now: number): boolean {
  return (
    item.event_id !== null && KEPT_KINDS.has(item.content.kind) && now - item.timestamp < KEEP_MS
  );
}

/**
 * Notes the messages a chat shows. Called with the timeline's items whenever they change; the
 * copies are written a moment later, all at once. An edited message replaces its copy.
 */
export function rememberMessages(
  roomId: string | null | undefined,
  items: readonly TimelineItemView[]
): void {
  if (!roomId || !preferences.keepDeletedMessages) return;
  const now = Date.now();
  for (const item of items) {
    if (looked.has(item)) continue;
    looked.add(item);
    if (!keepable(item, now) || item.event_id === null) continue;
    const key = keyOf(roomId, item.event_id);
    // A plain object, since the timeline's state cannot be stored as it is.
    waiting.set(key, {
      key,
      timestamp: item.timestamp,
      content: JSON.parse(JSON.stringify(item.content)) as TimelineItemContentView,
    });
  }
  if (waiting.size === 0 || flush !== undefined) return;
  flush = setTimeout(() => {
    flush = undefined;
    void store();
  }, QUIET_MS);
}

async function store(): Promise<void> {
  const batch = [...waiting.values()];
  waiting.clear();
  const db = await database();
  if (!db || !preferences.keepDeletedMessages) return;
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    for (const kept of batch) void transaction.store.put(kept);
    await transaction.done;
    for (const kept of batch) keys.add(kept.key);
  } catch (error) {
    console.debug('[zobel] messages not kept', error);
  }
}

/** Whether this device kept what the message said. Starts looking on first use. */
export function hasKeptCopy(roomId: string, eventId: string | null): boolean {
  if (!preferences.keepDeletedMessages || eventId === null) return false;
  void database();
  return keys.has(keyOf(roomId, eventId));
}

/** What the message said when this device last showed it, or null. */
export async function keptContent(
  roomId: string,
  eventId: string
): Promise<TimelineItemContentView | null> {
  if (!preferences.keepDeletedMessages) return null;
  const db = await database();
  if (!db) return null;
  try {
    const kept = (await db.get(STORE, keyOf(roomId, eventId))) as Kept | undefined;
    return kept?.content ?? null;
  } catch (error) {
    console.debug('[zobel] kept message unreadable', error);
    return null;
  }
}

/** Throws every copy away, when the setting is switched off. */
export async function forgetKeptMessages(): Promise<void> {
  clearTimeout(flush);
  flush = undefined;
  waiting.clear();
  keys.clear();
  looked = new WeakSet();
  const db = await opened;
  db?.close();
  opened = null;
  if (typeof indexedDB === 'undefined') return;
  try {
    await deleteDB(DATABASE);
  } catch (error) {
    console.debug('[zobel] kept messages not deleted', error);
  }
}
