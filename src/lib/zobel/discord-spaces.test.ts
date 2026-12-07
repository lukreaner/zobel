import type { RoomListItemView } from '#src/generated/protocol';
import { afterEach, expect, test } from 'vitest';

import { preferences } from '#lib/settings/preferences.svelte.js';

import { discordServer, standsAsSpace, withServerPictures } from './discord-spaces.js';

const space = (network: string | null): RoomListItemView =>
  ({
    room_id: '!server:example.test',
    room_kind: 'space',
    bridge: network === null ? null : { network, avatar_url: null },
  }) as RoomListItemView;

afterEach(() => {
  preferences.discordServersAsSpaces = true;
});

test("a space mautrix-discord made for a server is one, the account's own space is not", () => {
  expect(discordServer(space('Discord'))).toBe(true);
  expect(discordServer(space(null))).toBe(false);
  expect(discordServer(space('Telegram'))).toBe(false);
});

test('a server stands as a space only while the setting is on', () => {
  preferences.discordServersAsSpaces = true;
  expect(standsAsSpace(space('Discord'))).toBe(true);
  preferences.discordServersAsSpaces = false;
  expect(standsAsSpace(space('Discord'))).toBe(false);
});

const room = (id: string, fields: Partial<RoomListItemView>): RoomListItemView =>
  ({
    room_id: id,
    room_kind: 'text',
    state: 'joined',
    display_avatar_url: null,
    space_children: [],
    bridge: { network: 'Discord', avatar_url: null },
    ...fields,
  }) as RoomListItemView;

const server = room('!server:example.test', {
  room_kind: 'space',
  display_avatar_url: 'mxc://example.test/icon',
  space_children: [
    { room_id: '!general:example.test' } as RoomListItemView['space_children'][number],
    { room_id: '!own:example.test' } as RoomListItemView['space_children'][number],
    { room_id: '!matrix:example.test' } as RoomListItemView['space_children'][number],
  ],
});

test("a server's channel without a picture shows the server's", () => {
  const general = room('!general:example.test', {});
  const own = room('!own:example.test', { display_avatar_url: 'mxc://example.test/own' });
  const matrix = room('!matrix:example.test', { bridge: null });
  const shown = withServerPictures([server, general, own, matrix]);
  expect(shown[1]?.display_avatar_url).toBe('mxc://example.test/icon');
  // Its own picture and a room of Matrix in the same space stay as they are.
  expect(shown[2]).toBe(own);
  expect(shown[3]).toBe(matrix);
  // The same room gets the same object again, so a list does not draw it anew.
  expect(withServerPictures([server, general, own, matrix])[1]).toBe(shown[1]);
});

test('without a server with a picture the list is left as it is', () => {
  const rooms = [room('!general:example.test', {})];
  expect(withServerPictures(rooms)).toBe(rooms);
});
