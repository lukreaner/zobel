import { describe, expect, test, vi } from 'vitest';

vi.mock('$app/paths', () => ({
  resolve: (route: string, params: Record<string, string> = {}) =>
    route.replace('/(app)', '').replace(/\[(\w+)\]/g, (_, key: string) => params[key] ?? ''),
}));

import type { RoomListItemView, RoomSectionView } from '#src/generated/protocol';

import { notifiedRoomPath } from './notified-room.js';

function room(roomId: string, extra: Partial<RoomListItemView> = {}): RoomListItemView {
  return {
    room_id: roomId,
    room_kind: 'text',
    state: 'joined',
    is_direct: false,
    is_tombstoned: false,
    space_children: [],
    canonical_alias: null,
    ...extra,
  } as unknown as RoomListItemView;
}

const anna = room('!anna:example.test', { is_direct: true });
const band = room('!band:example.test');
const space = room('!space:example.test', {
  room_kind: 'space',
  space_children: [{ room_id: '!band:example.test' }],
} as unknown as Partial<RoomListItemView>);
const rooms = [anna, band, space];

function sections(home: string[]): (key: string) => RoomSectionView | undefined {
  return (key) =>
    ({
      home: { favourites: [], rooms: home, descendants: [] },
      '!space:example.test': { favourites: [], rooms: [], descendants: ['!band:example.test'] },
    })[key] as RoomSectionView | undefined;
}

describe('notifiedRoomPath', () => {
  test('keeps a direct chat under Home for someone who reads there', () => {
    expect(notifiedRoomPath(rooms, anna.room_id, 'home', true, sections([anna.room_id]))).toMatch(
      /^\/home\//
    );
  });

  test('opens it in its own list as Sable does when the reader is elsewhere', () => {
    expect(notifiedRoomPath(rooms, anna.room_id, null, true, sections([anna.room_id]))).toMatch(
      /^\/direct\//
    );
  });

  test('does not use Home where it is switched off or does not hold the chat', () => {
    expect(notifiedRoomPath(rooms, anna.room_id, 'home', false, sections([anna.room_id]))).toMatch(
      /^\/direct\//
    );
    expect(notifiedRoomPath(rooms, anna.room_id, 'home', true, sections([]))).toMatch(
      /^\/direct\//
    );
  });

  test('keeps a chat in the space the reader is in, and only one that is in it', () => {
    expect(notifiedRoomPath(rooms, band.room_id, space.room_id, true, sections([]))).toMatch(
      /^\/space\/.+\/.+/
    );
    expect(notifiedRoomPath(rooms, anna.room_id, space.room_id, true, sections([]))).toMatch(
      /^\/direct\//
    );
  });
});
