import { expect, test, vi } from 'vitest';
import type { SearchFilter } from '#src/generated/protocol';
import type { Source } from '#lib/zobel/ai/ocr/catalogue.js';
import { unpack } from '#lib/zobel/ai/ocr/index.js';
import { searchText } from './text-search';
vi.mock('#lib/settings/media-previews.svelte.js', () => ({
  mediaPreviewSettings: { shownIn: () => true },
}));
const owner = '@me:example.org';
const entry = { model: 'fast', text: 'Am Café 17.30 Uhr', at: 2, time: 1 } as const;
const file = {
  kind: 'file',
  filename: 'Ticket.pdf',
  mime: 'application/pdf',
  size: 500,
  source: 'mxc://server/a',
} as const;
const source: Source = {
  key: 'digest',
  room: '!r',
  event: '$1',
  sender: '@p',
  time: 4,
  content: file,
  format: 'pdf',
};
const filter: SearchFilter = {
  rooms: [],
  not_rooms: [],
  senders: [],
  not_senders: [],
  mentions: [],
  not_mentions: [],
  has: [],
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

test('only visible indexed attachments with matching terms and filters are returned', () => {
  const records = unpack(owner, null);
  records.index.set(source.key, entry);
  const wanted: SearchFilter = {
    ...filter,
    rooms: ['!r'],
    senders: ['@p'],
    after_ts: 1,
    has: ['file'],
    file_types: ['pdf'],
  };
  expect(searchText([source], records, 'cafe', wanted)).toHaveLength(1);
  expect(searchText([source], records, '', { ...wanted, phrases: ['Café 17.30'] })).toHaveLength(1);
  for (const extra of [
    { rooms: ['!other'] },
    { senders: ['@other'] },
    { before_ts: 2 },
    { pinned: true },
    { in_thread: true },
    { pattern: 'abc' },
    { not_has: ['file'] },
    { exclude: ['Uhr'] },
    { file_types: ['jpg'] },
    { has: ['location'] },
  ])
    expect(searchText([source], records, 'cafe', { ...wanted, ...extra } as SearchFilter)).toEqual(
      []
    );
  expect(searchText([], records, 'cafe', wanted)).toEqual([]);
});
