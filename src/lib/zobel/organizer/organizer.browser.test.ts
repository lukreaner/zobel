import { deleteDB, openDB, type DBSchema } from 'idb';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-svelte';
import { withRowFields } from '#lib/features/room/timeline/row-fixtures.js';
import { roomView } from '#lib/test-support/room-views.js';
import type { Rpc, TimelineItemView } from '#src/generated/protocol';
import { clipKey, collectMessage, collections, folders, useOrganizer } from './books.svelte.js';
import { deviceFiles } from './offline.js';
import Library from './Library.svelte';
import SaveDialog from './SaveDialog.svelte';

const mocks = vi.hoisted(() => ({
  eventItems: vi.fn<Rpc['timeline']['eventItems']>(),
  fetchMedia: vi.fn<(source: string) => Promise<Uint8Array<ArrayBuffer>>>(),
  saveBytes: vi.fn(() => Promise.resolve()),
}));
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('#lib/i18n.js', () => import('#lib/test-support/i18n.js'));
vi.mock('#lib/platform/overlay-back.svelte.js', () => ({ holdOverlayBack: () => {} }));
vi.mock('#lib/platform/files.js', () => ({ saveBytes: mocks.saveBytes }));
vi.mock('#lib/ui/toasts.svelte.js', () => ({ toasts: { info: vi.fn() } }));
vi.mock('#lib/core/context.js', () => ({
  useCoreClient: () => ({
    rpc: { timeline: { eventItems: mocks.eventItems } },
    media: { fetchMedia: mocks.fetchMedia },
  }),
}));
vi.mock('#lib/rooms/room-list.svelte.js', async (original) => ({
  ...(await original<object>()),
  useRoomList: () => ({ rooms: [room], labelFor: () => room.name }),
}));

const database = 'zobel-collection-files';
const owner = '@me-' + crypto.randomUUID() + ':example.org';
const other = owner + '.other';
const room = roomView({ name: 'Family', encrypted: true });
const event = '$tickets';
const text = 'Train home';
const bytes = new TextEncoder().encode('Return ticket for two, carriage 5');
const sources = ['private-source-A', 'private-source-B'];
const gallery: TimelineItemView = withRowFields({
  id: 'item',
  event_id: event,
  transaction_id: null,
  send_state: null,
  sender: '@alice:example.org',
  sender_name: 'Alice',
  sender_avatar: null,
  timestamp: 10,
  content: {
    kind: 'gallery',
    body: text,
    html: text,
    items: sources.map((source, i) => ({
      kind: 'file',
      filename: ['outbound.pdf', 'return.pdf'][i],
      caption: null,
      mime: 'application/pdf',
      size: bytes.byteLength,
      source,
    })),
  },
  in_reply_to: null,
  thread_root: null,
  thread_summary: null,
  reactions: [],
  is_own: false,
  read_by: [],
  read_timestamps: {},
  per_message_profile: null,
  bundled_link_previews: [],
  link_previews_removed: null,
  mention: 'none',
  forwarded: null,
  forum_title: null,
  shield: null,
  shared_by: null,
  redacted_on_ban: null,
});

afterEach(async () => {
  cleanup();
  useOrganizer(null);
  for (const id of [owner, other])
    localStorage.removeItem(collections.document.eventType + ':' + id);
  await deleteDB(database);
  vi.resetAllMocks();
});

interface Stored extends DBSchema {
  keys: { key: string; value: CryptoKey };
  files: { key: [string, string, number]; value: { iv: Uint8Array; data: ArrayBuffer } };
}

test('offline attachments persist as ciphertext with fresh nonces and non-exportable account keys', async () => {
  const local = await deviceFiles(owner);
  const raw = await openDB<Stored>(database);
  const id = clipKey('trip', event);
  try {
    await local.save(id, 0, bytes);
    const key = await raw.get('keys', owner);
    expect(key).toBeInstanceOf(CryptoKey);
    expect(key?.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    expect(key?.extractable).toBe(false);
    const first = await raw.get('files', [owner, id, 0]);
    if (!first) throw new Error('Missing encrypted file');
    expect(first.iv).toHaveLength(12);
    expect(first.data.byteLength).toBe(bytes.byteLength + 16);
    expect(new TextDecoder().decode(first.data)).not.toContain('Return ticket');
    await local.save(id, 0, bytes);
    const second = await raw.get('files', [owner, id, 0]);
    if (!second) throw new Error('Missing replacement file');
    expect(second.iv).not.toEqual(first.iv);
    expect(new Uint8Array(second.data)).not.toEqual(new Uint8Array(first.data));
  } finally {
    local.close();
    raw.close();
  }
  const reopened = await deviceFiles(owner);
  try {
    expect(await reopened.read(id, 0)).toEqual(bytes);
  } finally {
    reopened.close();
  }
});

test('the same clip can be saved, listed and removed independently across accounts and gallery slots', async () => {
  const id = clipKey('trip', event);
  const [a, b] = await Promise.all([deviceFiles(owner), deviceFiles(other)]);
  try {
    await a.save(id, 0, bytes);
    await a.save(id, 1, new Uint8Array([5]));
    expect(await b.list()).toEqual([]);
    await expect(b.read(id, 0)).rejects.toThrow();
    await b.save(id, 0, new Uint8Array([2]));
    expect(await a.list()).toEqual([
      [owner, id, 0],
      [owner, id, 1],
    ]);
    expect(await b.list()).toEqual([[other, id, 0]]);
    expect(await a.read(id, 0)).toEqual(bytes);
    await a.remove(id, 0);
    expect(await a.list()).toEqual([[owner, id, 1]]);
    await expect(a.read(id, 0)).rejects.toThrow();
    expect(await a.read(id, 1)).toEqual(new Uint8Array([5]));
    expect(await b.read(id, 0)).toEqual(new Uint8Array([2]));
  } finally {
    a.close();
    b.close();
  }
});

function button(name: string) {
  return page.getByRole('button', { name: 'zobel.organizer.' + name, exact: true });
}

test('save a gallery in a new collection, resolve originals only on request, and keep downloads local', async () => {
  await page.viewport(1100, 800);
  useOrganizer(owner);
  mocks.eventItems.mockResolvedValue([gallery]);
  mocks.fetchMedia.mockImplementation((source) =>
    Promise.resolve(source === sources[1] ? bytes : new Uint8Array([1]))
  );
  await render(SaveDialog);
  collectMessage(gallery, room.room_id, event, text);
  const dialog = page.getByRole('dialog', { name: 'zobel.organizer.organize' });
  await expect.element(dialog).toBeVisible();
  await expect.element(button('add')).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'zobel.organizer.folderName' }).fill('Travel');
  await button('add').click();
  await expect.element(dialog).not.toBeInTheDocument();
  const id = clipKey(folders()[0].id, event);
  expect(collections.get(id)).toMatchObject({
    type: 'clip',
    event,
    text,
    files: [
      { name: 'outbound.pdf', mime: 'application/pdf' },
      { name: 'return.pdf', mime: 'application/pdf' },
    ],
  });
  const snapshot = structuredClone(collections.document.snapshot());
  expect(JSON.stringify(snapshot)).not.toContain('private-source');
  expect(localStorage.getItem(collections.document.eventType + ':' + owner)).not.toContain(
    'private-source'
  );
  collectMessage(gallery, room.room_id, event, text);
  await expect.element(button('already')).toBeDisabled();
  cleanup();
  useOrganizer(null);
  useOrganizer(owner);
  await render(Library);
  await expect.element(page.getByRole('article').getByText(text)).toBeVisible();
  const link = page.getByRole('link', { name: 'Family' }).element();
  expect(new URL(link.getAttribute('href') ?? '', location.href).searchParams.get('event')).toBe(
    event
  );
  const search = page.getByRole('searchbox');
  await search.fill('missing');
  await expect.element(page.getByRole('article')).not.toBeInTheDocument();
  await search.fill('RETURN.pdf');
  await expect.element(page.getByRole('article')).toBeVisible();
  expect(mocks.eventItems).not.toHaveBeenCalled();
  expect(mocks.fetchMedia).not.toHaveBeenCalled();
  await button('offline').click();
  const download = page.getByRole('button', { name: '↓ return.pdf' });
  await expect.element(download).toBeVisible();
  expect(mocks.eventItems).toHaveBeenCalledExactlyOnceWith({
    room_id: room.room_id,
    event_ids: [event],
  });
  expect(mocks.fetchMedia).toHaveBeenCalledTimes(2);
  expect(collections.document.snapshot()).toEqual(snapshot);
  await download.click();
  await expect.poll(() => mocks.saveBytes.mock.calls.length).toBe(1);
  expect(mocks.saveBytes).toHaveBeenCalledWith(bytes, 'return.pdf', expect.any(String));
  useOrganizer(other);
  await expect.element(download).not.toBeInTheDocument();
  await expect.element(page.getByRole('article')).not.toBeInTheDocument();
  useOrganizer(owner);
  await expect.element(download).toBeVisible();
  expect(mocks.fetchMedia).toHaveBeenCalledTimes(2);
  await button('remove').click();
  await expect.element(download).not.toBeInTheDocument();
  const local = await deviceFiles(owner);
  try {
    await expect.poll(() => local.list()).toEqual([]);
  } finally {
    local.close();
  }
});

test('a remote folder deletion cannot redirect a pending confirmation to a different folder', async () => {
  useOrganizer(owner);
  collections.put('first', { type: 'folder', name: 'First', created: 1 });
  collections.put('second', { type: 'folder', name: 'Second', created: 2 });
  await render(Library);
  await button('delete').click();
  await expect.element(button('removeFolder')).toBeVisible();
  expect(
    collections.document.adopt({ v: 1, owner, rows: [{ id: 'first', revision: 2, value: null }] })
  ).toBe(true);
  await expect.element(button('removeFolder')).not.toBeInTheDocument();
  await expect.element(page.getByRole('heading', { name: /Second/ })).toBeVisible();
  expect(folders().map((f) => f.id)).toEqual(['second']);
});

test('a missing original leaves no partial file and the next retry can download and release it', async () => {
  useOrganizer(owner);
  collections.put('travel', { type: 'folder', name: 'Travel', created: 1 });
  collections.put(clipKey('travel', event), {
    type: 'clip',
    folder: 'travel',
    event,
    room: room.room_id,
    author: 'Alice',
    at: 10,
    text,
    files: [{ name: 'outbound.pdf', mime: 'application/pdf' }],
  });
  mocks.eventItems.mockResolvedValueOnce([]).mockResolvedValue([gallery]);
  mocks.fetchMedia.mockResolvedValue(bytes);
  await render(Library);
  await button('offline').click();
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(mocks.fetchMedia).not.toHaveBeenCalled();
  await expect.element(button('free')).not.toBeInTheDocument();
  await button('offline').click();
  await expect.element(button('free')).toBeVisible();
  await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  expect(mocks.fetchMedia).toHaveBeenCalledTimes(1);
  await button('free').click();
  await expect.element(button('free')).not.toBeInTheDocument();
  await expect.element(page.getByRole('article')).toBeVisible();
  const local = await deviceFiles(owner);
  try {
    expect(await local.list()).toEqual([]);
  } finally {
    local.close();
  }
});
