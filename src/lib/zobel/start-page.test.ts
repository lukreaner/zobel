// @vitest-environment happy-dom

import { afterEach, expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

import { lastList, lastListPath, listOfRoute, rememberList } from './start-page.js';

afterEach(() => {
  localStorage.clear();
});

const space = {
  room_id: '!space:example.org',
  room_kind: 'space',
  state: 'joined',
  is_tombstoned: false,
  canonical_alias: null,
} as unknown as RoomListItemView;

test('a page tells the list of chats it belongs to', () => {
  expect(listOfRoute('/(app)/direct/[roomId]', undefined)).toEqual({ kind: 'direct' });
  expect(listOfRoute('/(app)/home', undefined)).toEqual({ kind: 'home' });
  expect(listOfRoute('/(app)/rooms/[roomId]', undefined)).toEqual({ kind: 'rooms' });
  expect(listOfRoute('/(app)/space/[spaceId]/[roomId]', '!space:example.org')).toEqual({
    kind: 'space',
    spaceId: '!space:example.org',
  });
  expect(listOfRoute('/(app)/settings/[section]', undefined)).toBeNull();
  expect(listOfRoute('/(app)', undefined)).toBeNull();
  expect(listOfRoute(null, undefined)).toBeNull();
});

test('the list is remembered for each account', () => {
  rememberList('me', { kind: 'direct' });
  expect(lastList('me')).toEqual({ kind: 'direct' });
  expect(lastList('someone-else')).toBeNull();
});

test('the app starts in the list that was open last', () => {
  expect(lastListPath({ kind: 'direct' }, true, [], false)).toBe('/direct');
  expect(lastListPath({ kind: 'rooms' }, true, [], false)).toBe('/rooms');
  expect(lastListPath({ kind: 'home' }, true, [], false)).toBe('/home');
  // Home switched off since: as if there were no list.
  expect(lastListPath({ kind: 'home' }, false, [], false)).toBeNull();
  expect(lastListPath(null, true, [], true)).toBeNull();
});

test("a space's list waits for the rooms and is left out once the space is gone", () => {
  const list = { kind: 'space', spaceId: space.room_id } as const;
  expect(lastListPath(list, true, [], false)).toBeUndefined();
  expect(lastListPath(list, true, [space], true)).toBe('/space/!space%3Aexample.org');
  expect(lastListPath(list, true, [{ ...space, state: 'left' }], true)).toBeNull();
  expect(lastListPath(list, true, [], true)).toBeNull();
});
