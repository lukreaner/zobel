import { afterEach, describe, expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';
import { NO_UNREAD, type UnreadCount } from '#lib/rooms/unread.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

import {
  chatInboxDocument,
  forgetReturned,
  hasArchiveEntry,
  isArchived,
  lowPriorityNotificationTags,
  mutedByPriority,
  parseInbox,
  setArchived,
  setLowPriority,
  sidebarBadge,
  sidebarUnread,
  sortIntoInbox,
} from './chat-inbox.svelte.js';

const room = (roomId: string, timestamp: number): RoomListItemView =>
  ({ room_id: roomId, latest_event: { timestamp } }) as unknown as RoomListItemView;
const row = (chat: RoomListItemView) => ({ roomId: chat.room_id, room: chat, key: chat.room_id });

const ANNA = room('!anna:example.org', 1_000);
const NEWS = room('!news:example.org', 1_000);
const PAUL = room('!paul:example.org', 1_000);

afterEach(() => {
  preferences.quietLowPriority = true;
  preferences.muteLowPriority = true;
  for (const chat of [ANNA, NEWS, PAUL]) {
    setArchived(chat, false);
    setLowPriority(chat.room_id, false);
  }
});

describe('archive and low priority', () => {
  test('mutes messages by default, independently of sidebar badges and archive state', () => {
    setArchived(ANNA, true);
    expect(mutedByPriority(ANNA.room_id)).toBe(false);
    setLowPriority(NEWS.room_id, true);
    preferences.quietLowPriority = false;
    expect(mutedByPriority(NEWS.room_id)).toBe(true);
    preferences.muteLowPriority = false;
    expect(mutedByPriority(NEWS.room_id)).toBe(false);
    preferences.muteLowPriority = true;
    expect(mutedByPriority(NEWS.room_id)).toBe(true);
    setLowPriority(NEWS.room_id, false);
    expect(mutedByPriority(NEWS.room_id)).toBe(false);
  });

  test('updates background notification tags when another device changes priority', () => {
    const me = '@me:example.org';
    chatInboxDocument.adopt({ v: 1, lowPriority: [NEWS.room_id] });
    expect(lowPriorityNotificationTags(me, [])).toEqual([me + ' ' + NEWS.room_id]);
    preferences.muteLowPriority = false;
    expect(lowPriorityNotificationTags(me, [])).toEqual([]);
    preferences.muteLowPriority = true;
    chatInboxDocument.adopt({ v: 1, lowPriority: [] });
    expect(lowPriorityNotificationTags(me, [])).toEqual([]);
  });

  test('sorts chats into the list, low priority and the archive, keeping their order', () => {
    setArchived(ANNA, true);
    setLowPriority(NEWS.room_id, true);

    const sorted = sortIntoInbox([ANNA, NEWS, PAUL].map(row));

    expect(sorted.main.map((entry) => entry.roomId)).toEqual([PAUL.room_id]);
    expect(sorted.low.map((entry) => entry.roomId)).toEqual([NEWS.room_id]);
    expect(sorted.archive.map((entry) => entry.roomId)).toEqual([ANNA.room_id]);
  });

  test('an archived chat comes back with its next message, and is forgotten there', () => {
    setArchived(ANNA, true);
    const later = room(ANNA.room_id, Date.now() + 60_000);

    expect(isArchived(later)).toBe(false);
    forgetReturned([later]);
    expect(hasArchiveEntry(ANNA.room_id)).toBe(false);
  });

  test('travels to the other devices', () => {
    setArchived(ANNA, true);
    setLowPriority(NEWS.room_id, true);
    const { content } = chatInboxDocument.snapshot();
    setArchived(ANNA, false);
    setLowPriority(NEWS.room_id, false);

    expect(chatInboxDocument.adopt(content)).toBe(true);

    expect(isArchived(ANNA)).toBe(true);
    expect(sortIntoInbox([row(NEWS)]).low).toHaveLength(1);
  });

  test('reads only what is well formed', () => {
    expect(parseInbox({ archived: { a: 5, b: 'x' }, lowPriority: ['c', 3] })).toEqual({
      archived: { a: 5 },
      lowPriority: ['c'],
    });
    expect(parseInbox(null)).toEqual({ archived: {}, lowPriority: [] });
  });
});

describe('the sidebar', () => {
  const badges: Record<string, UnreadCount> = {
    [ANNA.room_id]: { unread: 2, highlight: 1, marked: false, notifying: 2 },
    [NEWS.room_id]: { unread: 30, highlight: 0, marked: true, notifying: 30 },
  };
  const list = {
    byId: (roomId: string) => [ANNA, NEWS, PAUL].find((chat) => chat.room_id === roomId),
    badgeUnreadFor: (chat: RoomListItemView) => badges[chat.room_id] ?? NO_UNREAD,
  };
  const section = {
    unread: { unread: 32, highlight: 1, marked: true, notifying: 32 },
    unread_rooms: [ANNA.room_id, NEWS.room_id],
  };

  test("takes the core's total while no chat of low priority is unread", () => {
    expect(sidebarUnread(section, list)).toBe(section.unread);
    expect(sidebarUnread(undefined, list)).toBe(NO_UNREAD);
  });

  test('leaves out chats of low priority', () => {
    setLowPriority(NEWS.room_id, true);

    expect(sidebarUnread(section, list)).toEqual(badges[ANNA.room_id]);
    expect(sidebarBadge(list)(NEWS)).toBe(NO_UNREAD);
    expect(sidebarBadge(list)(ANNA)).toBe(badges[ANNA.room_id]);
  });

  test('counts them again when the setting is off', () => {
    setLowPriority(NEWS.room_id, true);
    preferences.quietLowPriority = false;

    expect(sidebarUnread(section, list)).toBe(section.unread);
    expect(sidebarBadge(list)(NEWS)).toBe(badges[NEWS.room_id]);
  });
});
