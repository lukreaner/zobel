import type { RoomListItemView } from '#src/generated/protocol';
import { afterEach, expect, test } from 'vitest';

import { preferences } from '#lib/settings/preferences.svelte.js';

import { discordServer, standsAsSpace } from './discord-spaces.js';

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
