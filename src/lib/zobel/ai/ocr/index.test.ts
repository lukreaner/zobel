import { expect, test, vi } from 'vitest';
import type { CoreClient } from '#lib/core/client.svelte.js';
import type { RoomListItemView, SealedAccountDataView } from '#src/generated/protocol';
import { catalogue } from './catalogue';
import { documentFormat, readDocument, TEXT_LIMIT } from './documents';
import { exchange, merge, OCR_EVENT, snapshot, unpack } from './index';

vi.mock('#lib/settings/media-previews.svelte.js', () => ({
  mediaPreviewSettings: { shownIn: (room: RoomListItemView) => room.media_previews !== 'off' },
}));

const owner = '@me:example.org';
const digest = (id: number) => btoa(String(id).padStart(32, '0'));
const entry = { model: 'fast', text: 'Am Café 17.30 Uhr', at: 2, time: 1 } as const;

test('encrypted snapshots are bounded by UTF-8 bytes and hold no source URLs', () => {
  const local = unpack(owner, null);
  for (let i = 0; i < 10; i++)
    local.index.set(digest(i), { ...entry, time: i, text: 'ä'.repeat(5000) });
  const result = snapshot(owner, local);
  expect(result.limited).toBe(true);
  expect(result.content.entries[0][0]).toBe(digest(9));
  expect(new TextEncoder().encode(JSON.stringify(result.content)).length).toBeLessThan(40000);
  expect(unpack(owner, snapshot(owner, local, true).content)).toEqual(local);
  expect(() => unpack('@another:example.org', result.content)).toThrow();
  expect(() => unpack(owner, { ...result.content, entries: [['mxc://s/media', entry]] })).toThrow();
  expect(() =>
    unpack(owner, { ...result.content, entries: [[digest(0), { ...entry, model: 'api' }]] })
  ).toThrow();
});

test('a remote clear beats older records and local copies of the old index', () => {
  const local = unpack(owner, null);
  local.index.set(digest(1), entry);
  const remote = unpack(owner, null);
  remote.clearedAt = entry.at;
  remote.index.set(digest(2), { ...entry, at: 4 });
  merge(local, remote);
  expect([...local.index.keys()]).toEqual([digest(2)]);
  const stale = unpack(owner, null);
  stale.index.set(digest(1), entry);
  merge(local, stale);
  expect(local.index.size).toBe(1);
});

function syncCore() {
  const sealedData = vi.fn<() => Promise<SealedAccountDataView>>().mockResolvedValue({
    can_seal: true,
    state: 'sealed',
    content: null,
  });
  const setSealedData = vi.fn(() => Promise.resolve());
  const core = {
    session: { user_id: owner },
    encryption: { account_data_key: true },
    rpc: { account: { sealedData, setSealedData } },
  };
  return { core: core as unknown as CoreClient, sealedData, setSealedData };
}
test('a second device reads encrypted results without echoing or replacing them', async () => {
  const { core, sealedData, setSealedData } = syncCore();
  const first = unpack(owner, null);
  first.index.set(digest(1), entry);
  first.index.set(digest(2), { ...entry, model: 'mistral', text: 'Gate 7' });
  await exchange(core, owner, first, () => true, vi.fn());
  const content = snapshot(owner, first).content;
  expect(setSealedData).toHaveBeenCalledWith({ event_type: OCR_EVENT, content });
  sealedData.mockResolvedValue({ can_seal: true, state: 'sealed', content });
  const second = unpack(owner, null);
  await exchange(core, owner, second, () => true, vi.fn());
  expect(second.index).toEqual(first.index);
  expect(setSealedData).toHaveBeenCalledTimes(1);
});

test('plaintext, locked and cross-account states never upload', async () => {
  const { core, sealedData, setSealedData } = syncCore();
  const records = unpack(owner, null);
  records.index.set(digest(0), entry);
  for (const state of ['plain', 'locked'] as const) {
    sealedData.mockResolvedValue({ can_seal: true, state, content: {} });
    expect(await exchange(core, owner, records, () => true, vi.fn())).toBe('locked');
  }
  expect(await exchange(core, '@other:example.org', records, () => true, vi.fn())).toBe('locked');
  expect(setSealedData).not.toHaveBeenCalled();
});

const file = {
  kind: 'file',
  filename: 'Ticket.pdf',
  mime: 'application/pdf',
  size: 500,
  source: 'mxc://server/a',
} as const;
test('hidden rooms, spoilers and oversized documents never enter the catalogue', async () => {
  const files = [file, { ...file, size: 99999999 }, { ...file, filename: 'evil.exe', mime: null }];
  const attachments = vi.fn(({ kind }: { kind: string }) =>
    Promise.resolve({
      items: (kind === 'media' ? [{ ...file, kind: 'image', spoiler: '' }] : files).map(
        (content, i) => ({
          content,
          event_id: '$' + i,
          gallery_index: null,
          timestamp: 100,
          sender: '@p',
        })
      ),
      next_batch: null,
    })
  );
  const core = { rpc: { rooms: { attachments } } } as unknown as CoreClient;
  const rooms = [
    { state: 'joined', room_id: '!a' },
    { state: 'left', room_id: '!b' },
    { state: 'joined', room_id: '!c', media_previews: 'off' },
  ] as RoomListItemView[];
  const result = await catalogue(core, rooms, () => true);
  expect(attachments).toHaveBeenCalledTimes(2);
  expect(result.map((row) => row.room)).toEqual(['!a']);
});

test('documents are selected by type, respect the character limit and support cancellation', async () => {
  expect(documentFormat('ticket.PDF', null)).toBe('pdf');
  expect(documentFormat('unknown', 'text/plain; charset=utf-8')).toBe('text');
  expect(documentFormat('file.exe', null)).toBeNull();
  const controller = new AbortController();
  const data = new TextEncoder().encode('ü'.repeat(TEXT_LIMIT + 10));
  expect(await readDocument('text', data, controller.signal)).toHaveLength(TEXT_LIMIT);
  controller.abort();
  await expect(readDocument('text', data, controller.signal)).rejects.toThrow();
});
