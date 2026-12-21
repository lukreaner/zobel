/**
 * Archiving and low priority for chats, as in Beeper. An archived chat leaves the list for the
 * "Archive" at its end and comes back by itself with the next message after it was archived; a
 * chat of low priority stays in the section "Low priority" under the others, in the same order.
 * Both are kept here and synced as their own account data, like the per-chat choices of
 * `room-link-previews.svelte.ts`. Sable's core only models the tag "favourite", so this does not
 * read Matrix's `m.lowpriority` or Beeper's own archive.
 */
import { SvelteMap, SvelteSet } from 'svelte/reactivity';

import type { RoomListItemView, RoomSectionView } from '#src/generated/protocol';
import { readJson, writeJson } from '#lib/platform/local-json.js';
import { addUnread } from '#lib/rooms/spaces.js';
import { NO_UNREAD, type RoomUnread, type UnreadCount } from '#lib/rooms/unread.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

import { isSnoozed } from './reminders/reminders.svelte.js';

const STORAGE_KEY = 'zobel-chat-inbox';
const DOCUMENT_VERSION = 1;

export const CHAT_INBOX_ACCOUNT_DATA_TYPE = 'io.github.lukreaner.zobel.chat_inbox';

interface Stored {
  archived: Record<string, number>;
  lowPriority: string[];
}

/** Reads what was stored or synced, keeping only well-formed entries. */
export function parseInbox(value: unknown): Stored {
  const body =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const archived: Record<string, number> = {};
  if (typeof body.archived === 'object' && body.archived !== null) {
    for (const [roomId, at] of Object.entries(body.archived)) {
      if (typeof at === 'number' && Number.isFinite(at)) archived[roomId] = at;
    }
  }
  const lowPriority = Array.isArray(body.lowPriority)
    ? body.lowPriority.filter((roomId): roomId is string => typeof roomId === 'string')
    : [];
  return { archived, lowPriority };
}

const stored = readJson(STORAGE_KEY, parseInbox, { archived: {}, lowPriority: [] });
/** Archived chats, with when (milliseconds) they were archived. */
const archived = new SvelteMap<string, number>(Object.entries(stored.archived));
const lowPriority = new SvelteSet<string>(stored.lowPriority);

function snapshot(): Stored {
  return { archived: Object.fromEntries(archived), lowPriority: [...lowPriority] };
}

function persist(): void {
  writeJson(STORAGE_KEY, snapshot(), '[zobel] archive not stored');
}

function latestOf(room: RoomListItemView | undefined): number {
  return room?.latest_event?.timestamp ?? 0;
}

/** Whether the chat stays in the archive: archived, and nothing came after. */
export function isArchived(room: RoomListItemView | undefined, roomId = room?.room_id): boolean {
  if (!roomId) return false;
  const at = archived.get(roomId);
  return at !== undefined && latestOf(room) <= at;
}

export function hasArchiveEntry(roomId: string): boolean {
  return archived.has(roomId);
}

/** Archives a chat, or brings it back. */
export function setArchived(room: RoomListItemView, on: boolean): void {
  // Not before its newest message, whatever this device's clock says.
  if (on) archived.set(room.room_id, Math.max(Date.now(), latestOf(room)));
  else archived.delete(room.room_id);
  persist();
}

export function isLowPriority(roomId: string): boolean {
  return lowPriority.has(roomId);
}

export function setLowPriority(roomId: string, on: boolean): void {
  if (on) lowPriority.add(roomId);
  else lowPriority.delete(roomId);
  persist();
}

/**
 * Whether the sidebar (the bar of spaces and the list menu) leaves out this chat's unread
 * messages: it has low priority, and "No dot for chats of low priority" (Settings → Sidebar) is on.
 */
export function quietInSidebar(roomId: string): boolean {
  return preferences.quietLowPriority && lowPriority.has(roomId);
}

/** An overlay on message delivery only. The room's Matrix push rules stay intact. */
export function mutedByPriority(roomId: string): boolean {
  return preferences.muteLowPriority && lowPriority.has(roomId);
}

// Background pushes may target another signed-in account. Keep its last policy
// until it becomes active again, and drop tags for accounts that signed out.
// Tags use the same "user_id room_id" format as the notification model.
export function lowPriorityNotificationTags(
  active: string,
  accounts: readonly { user_id: string }[]
): string[] {
  const key = 'zobel-low-priority-notification-tags';
  const others = new Set(accounts.map((account) => account.user_id));
  others.delete(active);
  const tags = readJson<string[]>(
    key,
    (stored) =>
      Array.isArray(stored)
        ? stored.filter(
            (tag): tag is string => typeof tag === 'string' && others.has(tag.split(' ', 1)[0])
          )
        : [],
    []
  );
  if (preferences.muteLowPriority) {
    for (const id of lowPriority) tags.push(`${active} ${id}`);
  }
  writeJson(key, tags);
  return tags;
}

/** Where the badge of each chat comes from: the room list. */
interface Badges {
  byId(roomId: string): RoomListItemView | undefined;
  readonly badgeUnreadFor: RoomUnread;
}

/** The badge of a chat in the sidebar: none for one it leaves out (`quietInSidebar`). */
export function sidebarBadge(list: Badges): RoomUnread {
  return (room) => (quietInSidebar(room.room_id) ? NO_UNREAD : list.badgeUnreadFor(room));
}

/**
 * What a list (Home, Direct messages, a space) shows unread in the sidebar: the core's total,
 * or, where chats of low priority count towards it and the sidebar leaves them out, the badges
 * of its other unread chats added up as the core adds them.
 */
export function sidebarUnread(
  section: Pick<RoomSectionView, 'unread' | 'unread_rooms'> | undefined,
  list: Badges
): UnreadCount {
  if (!section) return NO_UNREAD;
  if (!section.unread_rooms.some(quietInSidebar)) return section.unread;
  return section.unread_rooms.reduce((total, roomId) => {
    const room = quietInSidebar(roomId) ? undefined : list.byId(roomId);
    return room ? addUnread(total, list.badgeUnreadFor(room)) : total;
  }, NO_UNREAD);
}

/** The rows of a list, sorted into the list itself, low priority, chats put off and the archive. */
export function sortIntoInbox<Row extends { roomId: string; room?: RoomListItemView }>(
  rows: readonly Row[]
): { main: Row[]; low: Row[]; snoozed: Row[]; archive: Row[] } {
  const main: Row[] = [];
  const low: Row[] = [];
  const snoozed: Row[] = [];
  const archive: Row[] = [];
  for (const row of rows) {
    if (isSnoozed(row.room, row.roomId)) snoozed.push(row);
    else if (isArchived(row.room, row.roomId)) archive.push(row);
    else if (lowPriority.has(row.roomId)) low.push(row);
    else main.push(row);
  }
  return { main, low, snoozed, archive };
}

/** Forgets archive entries of chats that came back with a new message. */
export function forgetReturned(rooms: readonly RoomListItemView[]): void {
  const back = rooms.filter((room) => archived.has(room.room_id) && !isArchived(room));
  if (back.length === 0) return;
  for (const room of back) archived.delete(room.room_id);
  persist();
}

/** Carries the archive and low priority to the reader's other devices. */
export const chatInboxDocument: SyncedDocument = {
  eventType: CHAT_INBOX_ACCOUNT_DATA_TYPE,
  sealed: true,

  snapshot: () => ({ content: { v: DOCUMENT_VERSION, ...snapshot() } }),

  adopt(content) {
    const body =
      typeof content === 'object' && content !== null && !Array.isArray(content)
        ? (content as Record<string, unknown>)
        : null;
    if (body?.v !== DOCUMENT_VERSION) return archived.size === 0 && lowPriority.size === 0;
    const next = parseInbox(body);
    archived.clear();
    for (const [roomId, at] of Object.entries(next.archived)) archived.set(roomId, at);
    lowPriority.clear();
    for (const roomId of next.lowPriority) lowPriority.add(roomId);
    persist();
    return true;
  },
};
