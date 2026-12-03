import { afterEach, describe, expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

import {
  chatInboxDocument,
  forgetReturned,
  hasArchiveEntry,
  isArchived,
  parseInbox,
  setArchived,
  setLowPriority,
  sortIntoInbox,
} from './chat-inbox.svelte.js';

const room = (roomId: string, timestamp: number): RoomListItemView =>
  ({ room_id: roomId, latest_event: { timestamp } }) as unknown as RoomListItemView;
const row = (chat: RoomListItemView) => ({ roomId: chat.room_id, room: chat, key: chat.room_id });

const ANNA = room('!anna:example.org', 1_000);
const NEWS = room('!news:example.org', 1_000);
const PAUL = room('!paul:example.org', 1_000);

afterEach(() => {
  for (const chat of [ANNA, NEWS, PAUL]) {
    setArchived(chat, false);
    setLowPriority(chat.room_id, false);
  }
});

describe('archive and low priority', () => {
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
