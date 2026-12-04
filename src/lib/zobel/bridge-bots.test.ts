import { expect, test, vi } from 'vitest';

vi.mock('$app/state', () => ({ page: { params: {} } }));
vi.mock('#lib/core/context.js', () => ({ useCoreClient: vi.fn() }));
vi.mock('#lib/rooms/room-list.svelte.js', () => ({
  findRoomByPathId: vi.fn(),
  useRoomList: vi.fn(),
}));

import { bridgeBotsOf, fromBridgeBot, withoutBridgeReaders } from './bridge-bots.svelte';

test('the bots of a room are the accounts its bridge state names', () => {
  const events = [
    {
      state_key: 'signal',
      content: { bridgebot: '@signalbot:example.org', protocol: { id: 'signal' } },
    },
    // The older event type of the same bridge names the same bot.
    { state_key: 'signal', content: { bridgebot: '@signalbot:example.org' } },
    { state_key: 'whatsapp', content: { bridgebot: '@whatsappbot:example.org' } },
  ];
  expect(bridgeBotsOf(events)).toEqual(['@signalbot:example.org', '@whatsappbot:example.org']);
});

test('bridge state that names no bot, or nonsense, yields none', () => {
  expect(bridgeBotsOf([{ content: { protocol: { id: 'signal' } } }])).toEqual([]);
  expect(bridgeBotsOf([{ content: { bridgebot: 42 } }, { content: null }, 'x', null])).toEqual([]);
  expect(bridgeBotsOf([{ content: { bridgebot: 'not a user id' } }])).toEqual([]);
});

test('nothing is hidden before a bridged chat has been opened with the setting on', () => {
  expect(fromBridgeBot({ sender: '@signalbot:example.org' })).toBe(false);
  expect(fromBridgeBot({ sender: null })).toBe(false);
});

test('read receipts stay as they are while no bridged chat is open', () => {
  const item = { read_by: ['@signalbot:example.org', '@anna:example.org'], read_timestamps: {} };
  expect(withoutBridgeReaders(item)).toBe(item);
});
