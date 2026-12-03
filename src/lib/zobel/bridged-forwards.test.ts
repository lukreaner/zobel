import { afterEach, describe, expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';
import { preferences } from '#lib/settings/preferences.svelte.js';

import { bridgedForwardParams, forwardsCleanly } from './bridged-forwards.js';

const rooms: Record<string, Partial<RoomListItemView>> = {
  '!whatsapp:example.org': { bridge: { network: 'WhatsApp', avatar_url: null } },
  '!matrix:example.org': { bridge: null },
};
const roomList = {
  byId: (roomId: string | null | undefined) =>
    (roomId ? rooms[roomId] : undefined) as RoomListItemView | undefined,
};

afterEach(() => {
  preferences.cleanBridgedForwards = true;
});

describe('forwards to bridged chats', () => {
  test('a bridged chat gets the message without the header', () => {
    expect(forwardsCleanly(roomList, '!whatsapp:example.org')).toBe(true);
    expect(bridgedForwardParams(roomList, '!whatsapp:example.org')).toEqual({ zobel_plain: true });
  });

  test('a chat of Matrix alone, or one not in the list, keeps Sable’s forward', () => {
    expect(bridgedForwardParams(roomList, '!matrix:example.org')).toEqual({});
    expect(bridgedForwardParams(roomList, '!unknown:example.org')).toEqual({});
  });

  test('switched off, every chat keeps Sable’s forward', () => {
    preferences.cleanBridgedForwards = false;

    expect(bridgedForwardParams(roomList, '!whatsapp:example.org')).toEqual({});
  });
});
