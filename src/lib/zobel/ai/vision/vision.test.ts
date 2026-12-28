import { expect, test, vi } from 'vitest';
import type { CoreClient } from '#lib/core/client.svelte.js';
import type { RoomListItemView, SearchFilter } from '#src/generated/protocol';
import { catalogue, rank, type Picture } from './catalogue';
import { options, restriction } from './settings';
import { exchange, type Records } from './sync';
import {
  compress,
  DEFAULT_SHARE,
  IMAGE_EVENT,
  merge,
  pack,
  pictureKey,
  similarity,
  unpack,
  type Index,
} from './vectors';

vi.mock('#lib/settings/media-previews.svelte.js', () => ({
  mediaPreviewSettings: { shownIn: (room: RoomListItemView) => room.media_previews !== 'off' },
}));
const owner = '@you:example.org';
const query = new Float32Array(512);
query[0] = 1;
function feature(x: number, y: number, time = 1) {
  const vector = new Float32Array(512);
  vector.set([x, y]);
  return { data: compress(vector), at: 100, time };
}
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
const image = {
  kind: 'image',
  filename: 'IMG_001.jpg',
  source: 'mxc://example.org/1',
  mime: 'image/jpeg',
  thumbnail: null,
  width: 160,
  height: 160,
  spoiler: null,
  blurhash: null,
  alt: null,
} as const;
const car: Picture = { key: 'car', room: '!r', event: '$1', sender: '@a', time: 7, content: image };

test('image search, automatic processing and sync are opt-in and device restrictions fail closed', () => {
  const defaults = options(null);
  expect(defaults).toMatchObject({ enabled: false, automatic: false, sync: false });
  expect(options('{"enabled":1,"sensitivity":"x"}')).toEqual(defaults);
  const settings = { ...defaults, wifi: true, charging: true };
  expect(restriction(settings, undefined, true)).toBe('wifi');
  expect(restriction(settings, 'cellular', true)).toBe('wifi');
  expect(restriction(settings, 'wifi', undefined)).toBe('charging');
  expect(restriction(settings, 'wifi', false)).toBe('charging');
  expect(restriction(settings, 'wifi', true)).toBeNull();
});

test('scores measure cosine similarity after quantization and rank by content', () => {
  const index: Index = new Map([
    ['car', feature(1, 0)],
    ['dog', feature(0, 1)],
    ['road', feature(3, 4)],
  ]);
  const road = { ...car, key: 'road', time: 8 };
  const rows = [road, { ...car, key: 'dog' }, car];
  expect(similarity(query, feature(3, 4).data)).toBeCloseTo(0.6, 2);
  expect(rank(rows, index, query, filter, 0.5)).toEqual([car, road]);
  expect(rank(rows, index, query, filter, 0.8)).toEqual([car]);
  expect(rank(rows, index, query, { ...filter, file_types: ['jpg'], after_ts: 8 }, 0.5)).toEqual([
    road,
  ]);
  expect(() => compress(new Float32Array(512))).toThrow();
});

test.each([
  { rooms: ['!other'] },
  { not_rooms: ['!r'] },
  { senders: ['@b'] },
  { not_senders: ['@a'] },
  { has: ['video'] },
  { not_has: ['image'] },
  { after_ts: 8 },
  { before_ts: 6 },
  { not_file_types: ['jpeg'] },
  { in_thread: true },
  { mentions: ['@a'] },
  { pinned: false },
  { phrases: ['private'] },
  { pattern: 'x' },
])('never widens a filter %j', (extra) => {
  expect(
    rank(
      [car],
      new Map([['car', feature(1, 0)]]),
      query,
      { ...filter, ...extra } as SearchFilter,
      0.2
    )
  ).toEqual([]);
});

test('the catalogue follows pagination and excludes hidden rooms, spoilers and videos', async () => {
  const entry = {
    event_id: '$one',
    gallery_index: 0,
    timestamp: 100,
    sender: '@a',
    content: image,
  };
  const attachments = vi
    .fn()
    .mockResolvedValueOnce({
      items: [entry, { ...entry, content: { ...image, spoiler: '' } }],
      next_batch: 'next',
    })
    .mockResolvedValueOnce({
      items: [
        { ...entry, gallery_index: 1 },
        { ...entry, content: { kind: 'video' } },
      ],
      next_batch: null,
    });
  const rooms = [
    { room_id: '!a', state: 'joined' },
    { room_id: '!b', state: 'left' },
    { room_id: '!c', state: 'joined', media_previews: 'off' },
  ] as RoomListItemView[];
  const result = await catalogue(
    { rpc: { rooms: { attachments } } } as unknown as CoreClient,
    rooms,
    () => true
  );
  expect(attachments).toHaveBeenCalledTimes(2);
  expect(attachments).toHaveBeenLastCalledWith(
    expect.objectContaining({ room_id: '!a', from: 'next' })
  );
  expect(result).toHaveLength(2);
  expect(result[0].key).not.toBe(result[1].key);
});

test('packed vectors retain no filename, URL or media key and are bound to owner and media version', async () => {
  const key = await pictureKey('!r', '$1', null, 'secret-source');
  expect(key).not.toBe(await pictureKey('!r', '$1', null, 'edited'));
  const index: Index = new Map([[key, feature(3, 4)]]);
  const packed = pack(owner, 0, index);
  expect(JSON.stringify(packed)).not.toContain('secret-source');
  expect(unpack(owner, packed).index).toEqual(index);
  expect(() => unpack('@other:example.org', packed)).toThrow();
  expect(() => unpack(owner, { ...packed, share: { count: 999999, updated: 1 } })).toThrow();
  expect(() => unpack(owner, { ...packed, entries: [[key, 1, 1, 'bad']] })).toThrow();
});

test('a synced reader imports vectors and the limit without uploading or needing an image encoder', async () => {
  const index: Index = new Map();
  for (let i = 1; i <= 55; i++)
    index.set(await pictureKey('!room', '$' + i, null, 'secret'), feature(1, 0, i));
  const computer: Records = { index, clearedAt: 0, share: { count: 50, updated: 1 } };
  let content: unknown = null;
  const setSealedData = vi.fn((request: { event_type: string; content: unknown }) => {
    expect(request.event_type).toBe(IMAGE_EVENT);
    content = request.content;
    return Promise.resolve();
  });
  const account = {
    sealedData: () =>
      Promise.resolve({ content, can_seal: true, state: content ? 'sealed' : 'plain' }),
    setSealedData,
  };
  const core = {
    session: { user_id: owner },
    encryption: { account_data_key: true },
    rpc: { account },
  } as unknown as CoreClient;
  expect(await exchange(core, owner, computer, () => true, vi.fn())).toBe('limited');
  expect(index.size).toBe(55);
  const phone: Records = { index: new Map(), clearedAt: 0, share: DEFAULT_SHARE };
  expect(await exchange(core, owner, phone, () => true, vi.fn())).toBe('idle');
  expect(phone.share.count).toBe(50);
  expect(phone.index.size).toBe(50);
  expect(Math.min(...Array.from(phone.index.values(), (x) => x.time))).toBe(6);
  expect(setSealedData).toHaveBeenCalledTimes(1);
  phone.index.clear();
  phone.clearedAt = 200;
  await exchange(core, owner, phone, () => true, vi.fn());
  await exchange(core, owner, computer, () => true, vi.fn());
  expect(index.size).toBe(0);
  expect(merge(index, new Map([['old', feature(1, 0)]]), 200)).toBe(false);
});

test.each([
  { state: 'locked', can_seal: true, content: null },
  { state: 'plain', can_seal: false, content: null },
  { state: 'plain', can_seal: true, content: {} },
])('no plaintext or locked overwrite %j', async (response) => {
  const account = { sealedData: () => Promise.resolve(response), setSealedData: vi.fn() };
  const core = {
    session: { user_id: owner },
    encryption: { account_data_key: true },
    rpc: { account },
  } as unknown as CoreClient;
  expect(
    await exchange(
      core,
      owner,
      { index: new Map(), clearedAt: 1, share: DEFAULT_SHARE },
      () => true,
      vi.fn()
    )
  ).toBe('locked');
  expect(account.setSealedData).not.toHaveBeenCalled();
});
