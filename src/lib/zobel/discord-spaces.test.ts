import type { RoomListItemView } from '#src/generated/protocol';
import { afterEach, expect, test } from 'vitest';

import { preferences } from '#lib/settings/preferences.svelte.js';

import { standingServers, withServerPictures } from './discord-spaces.js';

type Child = RoomListItemView['space_children'][number];

const room = (id: string, fields: Partial<RoomListItemView> = {}): RoomListItemView =>
  ({
    room_id: id,
    room_kind: 'text',
    state: 'joined',
    display_avatar_url: null,
    space_children: [],
    bridge: { network: 'Discord', avatar_url: null },
    ...fields,
  }) as RoomListItemView;

const space = (id: string, children: string[], fields: Partial<RoomListItemView> = {}) =>
  room(id, {
    room_kind: 'space',
    space_children: children.map((child) => ({ room_id: child }) as Child),
    ...fields,
  });

// As mautrix-discord lays them out: the account's space (no m.bridge) holds the server, the
// server its categories, a category its channels; a channel may also sit in the server itself.
const account = space('!account:x', ['!server:x'], { bridge: null });
const server = space('!server:x', ['!voice:x', '!lobby:x'], {
  display_avatar_url: 'mxc://x/icon',
});
const category = space('!voice:x', ['!talk:x']);
const talk = room('!talk:x');
const lobby = room('!lobby:x');
const plain = space('!plain:x', [], { bridge: null });

afterEach(() => {
  preferences.discordServersAsSpaces = true;
});

test('a server stands as a space, its categories and the account space do not', () => {
  preferences.discordServersAsSpaces = true;
  expect([...standingServers([account, server, category, plain])]).toEqual(['!server:x']);
  preferences.discordServersAsSpaces = false;
  expect(standingServers([account, server, category, plain]).size).toBe(0);
});

test("a server's categories and channels without a picture show the server's", () => {
  const own = room('!own:x', { display_avatar_url: 'mxc://x/own' });
  const withOwn = space('!server:x', ['!voice:x', '!lobby:x', '!own:x', '!matrix:x'], {
    display_avatar_url: 'mxc://x/icon',
  });
  const matrix = room('!matrix:x', { bridge: null });
  const shown = withServerPictures([account, withOwn, category, talk, lobby, own, matrix]);
  const picture = (id: string) => shown.find((item) => item.room_id === id)?.display_avatar_url;
  expect(picture('!voice:x')).toBe('mxc://x/icon');
  expect(picture('!talk:x')).toBe('mxc://x/icon');
  expect(picture('!lobby:x')).toBe('mxc://x/icon');
  // Its own picture, a room of Matrix and the account's space stay as they are.
  expect(shown.find((item) => item.room_id === '!own:x')).toBe(own);
  expect(shown.find((item) => item.room_id === '!matrix:x')).toBe(matrix);
  expect(shown[0]).toBe(account);
  // The same room gets the same object again, so a list does not draw it anew.
  const again = withServerPictures([account, withOwn, category, talk, lobby, own, matrix]);
  expect(again.find((item) => item.room_id === '!talk:x')).toBe(
    shown.find((item) => item.room_id === '!talk:x')
  );
});

test('without a server with a picture the list is left as it is', () => {
  const rooms = [account, space('!server:x', ['!lobby:x']), lobby];
  expect(withServerPictures(rooms)).toBe(rooms);
});
