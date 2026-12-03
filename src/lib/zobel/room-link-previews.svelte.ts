/**
 * Link previews switched off for single chats: a room where newsletters arrive every morning
 * fills up with cards for every link, while other chats keep them. Sable's own settings
 * (Media → link previews and embeds) stay the default; a chat can only be set to show none.
 *
 * A thread can differ from its chat, either way: a thread of links in a chat without previews,
 * or a thread full of them in a chat that keeps its own (`ThreadLinkPreviewButton.svelte`).
 * A thread keeps a choice only while it differs from its chat's.
 *
 * The chats are kept here and synced as their own account data, like the per-chat choice of
 * `manual-read-receipts.svelte.ts`.
 */
import { createContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';

import { readJson, writeJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';

import { choiceOfSpaces } from './space-choices.svelte.js';

const STORAGE_KEY = 'zobel-room-link-previews';
const THREADS_STORAGE_KEY = 'zobel-thread-link-previews';
const DOCUMENT_VERSION = 1;

export const ROOM_LINK_PREVIEWS_ACCOUNT_DATA_TYPE = 'io.github.lukreaner.zobel.link_previews';

/**
 * Chats and spaces by ID with their own choice: `false` where link previews are off, `true` for
 * a chat that keeps them in a space that has them off.
 */
const rooms = new SvelteMap<string, boolean>(readJson(STORAGE_KEY, parseRoomChoices, []));

/** Threads by `threadKey`, with the choice they have where it differs from their chat's. */
const threads = new SvelteMap<string, boolean>(
  readJson(THREADS_STORAGE_KEY, parseStoredThreads, [])
);

function threadKey(roomId: string, rootId: string): string {
  // Neither a room ID nor an event ID holds a space.
  return `${roomId} ${rootId}`;
}

function parseStoredThreads(value: unknown): [string, boolean][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
  return Object.entries(value).filter(
    (entry): entry is [string, boolean] => typeof entry[1] === 'boolean' && entry[0].includes(' ')
  );
}

/** Reads `{ roomId: { rootId: boolean } }`, as the account keeps the threads' choices. */
export function parseThreadChoices(value: unknown): [string, boolean][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
  const entries: [string, boolean][] = [];
  for (const [roomId, roots] of Object.entries(value as Record<string, unknown>)) {
    if (typeof roots !== 'object' || roots === null || Array.isArray(roots)) continue;
    for (const [rootId, shown] of Object.entries(roots)) {
      if (typeof shown === 'boolean') entries.push([threadKey(roomId, rootId), shown]);
    }
  }
  return entries;
}

function threadChoicesByRoom(): Record<string, Record<string, boolean>> {
  const byRoom: Record<string, Record<string, boolean>> = {};
  for (const [key, shown] of threads) {
    const [roomId, rootId] = key.split(' ');
    if (roomId && rootId) (byRoom[roomId] ??= {})[rootId] = shown;
  }
  return byRoom;
}

/** Reads `{ roomId: boolean }` and drops everything else. */
export function parseRoomChoices(value: unknown): [string, boolean][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];

  return Object.entries(value).filter(
    (entry): entry is [string, boolean] => typeof entry[1] === 'boolean'
  );
}

function persist(): void {
  writeJson(STORAGE_KEY, Object.fromEntries(rooms), '[zobel] link preview choices not stored');
  writeJson(
    THREADS_STORAGE_KEY,
    Object.fromEntries(threads),
    '[zobel] thread link preview choices not stored'
  );
}

/** What a chat (or space) follows without a choice of its own: the nearest space's, else on. */
export function inheritedLinkPreviews(roomId: string | null | undefined): boolean {
  return choiceOfSpaces(roomId, (spaceId) => rooms.get(spaceId)) ?? true;
}

/** Whether this chat shows link previews, as far as its own choice and its spaces' go. */
export function roomShowsLinkPreviews(roomId: string | null | undefined): boolean {
  if (!roomId) return true;
  return rooms.get(roomId) ?? inheritedLinkPreviews(roomId);
}

/** Sets a chat's or a space's choice; the same as it would follow anyway is no choice. */
export function setRoomShowsLinkPreviews(roomId: string, shown: boolean): void {
  if (shown === inheritedLinkPreviews(roomId)) rooms.delete(roomId);
  else rooms.set(roomId, shown);
  persist();
}

/** Whether this thread shows link previews: its own choice, else its chat's. */
export function threadShowsLinkPreviews(
  roomId: string | null | undefined,
  rootId: string | null | undefined
): boolean {
  if (!roomId || !rootId) return roomShowsLinkPreviews(roomId);
  return threads.get(threadKey(roomId, rootId)) ?? roomShowsLinkPreviews(roomId);
}

/** Whether the thread has a choice of its own, which differs from its chat's. */
export function threadHasOwnLinkPreviewChoice(roomId: string, rootId: string): boolean {
  return threads.has(threadKey(roomId, rootId));
}

/** Sets a thread's choice; the same as its chat's leaves it following the chat again. */
export function setThreadShowsLinkPreviews(roomId: string, rootId: string, shown: boolean): void {
  if (shown === roomShowsLinkPreviews(roomId)) threads.delete(threadKey(roomId, rootId));
  else threads.set(threadKey(roomId, rootId), shown);
  persist();
}

function adoptRoomChoices(entries: [string, boolean][]): void {
  rooms.clear();
  for (const [roomId, shown] of entries) rooms.set(roomId, shown);
  persist();
}

/** Carries the per-chat choices to the reader's other devices. */
export const roomLinkPreviewsDocument: SyncedDocument = {
  eventType: ROOM_LINK_PREVIEWS_ACCOUNT_DATA_TYPE,
  sealed: true,

  snapshot: () => ({
    content: {
      v: DOCUMENT_VERSION,
      rooms: Object.fromEntries(rooms),
      threads: threadChoicesByRoom(),
    },
  }),

  adopt(content) {
    const body =
      typeof content === 'object' && content !== null && !Array.isArray(content)
        ? (content as Record<string, unknown>)
        : null;
    // Nothing usable on the account yet: local choices, if there are any, get uploaded.
    if (body?.v !== DOCUMENT_VERSION) return rooms.size === 0 && threads.size === 0;

    adoptRoomChoices(parseRoomChoices(body.rooms));
    // Zobel before 0.26.0 writes no threads: those of this device stay until it writes again.
    if ('threads' in body) {
      threads.clear();
      for (const [key, shown] of parseThreadChoices(body.threads)) threads.set(key, shown);
      persist();
    }
    return true;
  },
};

const [useRoomOfMessages, provideRoomOfMessages, hasRoomOfMessages] =
  createContext<() => string | null>();
const [useThreadOfMessages, provideThreadOfMessages, hasThreadOfMessages] =
  createContext<() => string | null>();

/** Tells the messages below which chat they are in. Call it where a chat's view starts. */
export function provideLinkPreviewRoom(roomId: () => string | null): void {
  provideRoomOfMessages(roomId);
}

/** Tells the messages below which thread they are in. Call it where a thread's view starts. */
export function provideLinkPreviewThread(rootId: () => string | null): void {
  provideThreadOfMessages(rootId);
}

/**
 * Whether the messages of the chat (or thread) around them may show link previews. Call it while a
 * component starts; outside a chat's view (search, inbox) they follow Sable's settings alone.
 */
export function useLinkPreviewsShown(): () => boolean {
  const room = hasRoomOfMessages() ? useRoomOfMessages() : null;
  const thread = hasThreadOfMessages() ? useThreadOfMessages() : null;
  return () =>
    room === null ||
    (thread === null ? roomShowsLinkPreviews(room()) : threadShowsLinkPreviews(room(), thread()));
}
