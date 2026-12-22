import { expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';
import type { WidgetChats } from '#lib/settings/definitions.js';
import { NO_UNREAD } from '#lib/rooms/unread.js';

import { avatarKey, WIDGET_LIMIT, widgetRows } from './widget-rows';

const room = (id: string, timestamp: number, more: Partial<RoomListItemView> = {}) =>
  ({
    room_id: id,
    display_name: id.slice(1),
    state: 'joined',
    room_kind: 'text',
    tags: [],
    latest_event: { timestamp, body: `said ${id}` },
    ...more,
  }) as unknown as RoomListItemView;

const rooms = [
  room('!old', 1),
  room('!new', 3, { display_avatar_url: 'mxc://a/b' }),
  room('!loved', 2, { tags: ['favourite'] }),
  room('!space', 9, { room_kind: 'space' }),
  room('!asked', 9, { state: 'invited' }),
  room('!away', 9),
];

const rows = (show: WidgetChats, previews = true) =>
  widgetRows(rooms, {
    show,
    previews,
    unreadFor: (entry) => ({ ...NO_UNREAD, unread: entry.room_id === '!old' ? 4 : 0 }),
    hidden: (entry) => entry.room_id === '!away',
    said: (entry) => entry.latest_event?.body ?? '',
    avatarOf: (entry) => entry.display_avatar_url ?? null,
  });

test('the newest chats first, without spaces, invites and what was put away', () => {
  expect(rows('recent').map((row) => row.roomId)).toEqual(['!new', '!loved', '!old']);
  expect(rows('unread').map((row) => [row.roomId, row.unread])).toEqual([['!old', 4]]);
  expect(rows('favourites').map((row) => row.roomId)).toEqual(['!loved']);
});

test('without previews nothing that was written leaves the app', () => {
  expect(rows('recent')[0].said).toBe('said !new');
  expect(rows('recent', false).map((row) => row.said)).toEqual(['', '', '']);
});

test('a picture goes by a key the plugin takes for a file name', () => {
  expect(rows('recent')[0].avatar).toBe(avatarKey('mxc://a/b'));
  expect(avatarKey('mxc://a/b')).toMatch(/^[a-z0-9]{1,64}$/);
  expect(avatarKey('mxc://a/c')).not.toBe(avatarKey('mxc://a/b'));
  expect(rows('recent')[1].avatar).toBe('');
});

test('no more than the widget keeps', () => {
  const many = Array.from({ length: 50 }, (_, index) => room(`!${String(index)}`, index));
  const shown = widgetRows(many, {
    show: 'recent',
    previews: true,
    unreadFor: () => NO_UNREAD,
    hidden: () => false,
    said: () => '',
    avatarOf: () => null,
  });
  expect(shown).toHaveLength(WIDGET_LIMIT);
});
