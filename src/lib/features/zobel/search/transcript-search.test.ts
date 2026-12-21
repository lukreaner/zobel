import { expect, test, vi } from 'vitest';

import type { SearchFilter } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';

import { heard, placesOf, searchTranscripts } from './transcript-search';

const none: SearchFilter = {
  rooms: [],
  senders: [],
  mentions: [],
  has: [],
  not_rooms: [],
  not_senders: [],
  not_mentions: [],
  not_has: [],
  after_ts: null,
  before_ts: null,
  phrases: [],
  exclude: [],
  pinned: null,
  in_thread: null,
  file_types: [],
  not_file_types: [],
  pattern: null,
  state_events: null,
};

test('every word has to begin a word that was said, whatever its case and accents', () => {
  const said = 'Bring bitte noch Brötchen vom Bäcker mit';
  expect(heard(said, 'brotchen BÄCK', none)).toBe(true);
  expect(heard(said, 'chen', none)).toBe(false);
  expect(heard(said, 'Brötchen Milch', none)).toBe(false);
  expect(heard(said, '', none)).toBe(false);
  expect(heard(said, '?!', none)).toBe(false);
  expect(heard(said, '', { phrases: ['noch brötchen'], exclude: [] })).toBe(true);
  expect(heard(said, 'bring', { phrases: [], exclude: ['Bäcker'] })).toBe(false);
});

test('the filters of the search count for transcripts too, newest first', () => {
  const transcripts = [
    ['$old', { text: 'Peugeot in der Werkstatt' }],
    ['$new', { text: 'Der Peugeot ist fertig' }],
    ['$lost', { text: 'Peugeot' }],
  ] as const;
  const places = new Map([
    ['$old', { room: '!a', sender: '@lena', sent: 10 }],
    ['$new', { room: '!b', sender: '@paul', sent: 20 }],
  ]);
  const found = (filter: Partial<SearchFilter>) =>
    searchTranscripts(transcripts, places, 'peugeot', { ...none, ...filter }).map(
      (hit) => hit.event
    );
  expect(found({})).toEqual(['$new', '$old']);
  expect(found({ rooms: ['!a'] })).toEqual(['$old']);
  expect(found({ not_senders: ['@lena'] })).toEqual(['$new']);
  expect(found({ after_ts: 15 })).toEqual(['$new']);
  expect(found({ has: ['audio'] })).toEqual(['$new', '$old']);
  expect(found({ has: ['image'] })).toEqual([]);
  expect(found({ pinned: true })).toEqual([]);
});

test('the search index says where a voice message is, page by page until all are found', async () => {
  const hit = (id: string) => ({
    event_id: id,
    room_id: '!a',
    sender: '@lena',
    origin_server_ts: 5,
  });
  const messages = vi
    .fn()
    .mockResolvedValueOnce({ hits: Array.from({ length: 100 }, (_, n) => hit(`$${String(n)}`)) })
    .mockResolvedValueOnce({ hits: [hit('$wanted')] });
  const core = { rpc: { search: { messages } } } as unknown as CoreClient;
  const places = await placesOf(core, new Set(['$wanted', '$gone']), () => true);
  expect([...places]).toEqual([['$wanted', { room: '!a', sender: '@lena', sent: 5 }]]);
  expect(messages).toHaveBeenCalledTimes(2);
  expect(messages.mock.calls[1][0]).toMatchObject({ query: '', offset: 100 });
});
