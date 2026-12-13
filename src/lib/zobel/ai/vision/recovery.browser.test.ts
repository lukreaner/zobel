import { expect, test, vi } from 'vitest';
import type { CoreClient } from '#lib/core/client.svelte.js';
import type { RoomListItemView } from '#src/generated/protocol';
import { startImageSearch, imageSearch, vision } from './search.svelte.js';
import { openIndex } from './storage';
import { pictureKey } from './vectors';

vi.mock('#lib/settings/media-previews.svelte.js', () => ({
  mediaPreviewSettings: { shownIn: () => true },
}));
vi.mock('./models', () => ({
  installedModels: async () => ({ text: true, image: true }),
}));
vi.mock('./encoder', () => ({
  stopEncoder: () => {},
  embed: async (bytes: Uint8Array) => {
    if (bytes[0] === 2) throw new Error('Model unavailable');
    return bytes[0] ? new Float32Array(512).fill(1) : null;
  },
}));

test('a run of missing and corrupt files cannot block indexing or a manual retry', async () => {
  const owner = '@test-' + crypto.randomUUID() + ':example.org';
  const room = '!room:example.org';
  const db = await openIndex(owner);
  const keys = await Promise.all(
    Array.from({ length: 1018 }, (_, i) => pictureKey(room, '$old' + i, null, 'old'))
  );
  for (const key of keys) db.index.set(key, { at: 1, time: 1, data: new Int8Array(512).fill(1) });
  await db.save(db.index, 0, db.share);
  db.close();

  const sources = ['old', ...Array<string>(6).fill('missing'), 'corrupt', 'valid'];
  let recovered = false;
  const fetchMedia = vi.fn(async (source: string) => {
    if (!recovered && source === 'missing') throw new Error('Not found');
    return new Uint8Array([source === 'corrupt' ? 0 : source === 'model' ? 2 : 1]);
  });
  const core = {
    session: { user_id: owner },
    subscribeEvents: () => () => {},
    media: { fetchMedia },
    rpc: {
      rooms: {
        attachments: async () => ({
          items: sources.map((source, i) => ({
            event_id: i ? '$' + i : '$old0',
            gallery_index: null,
            sender: owner,
            timestamp: 100 - i,
            content: { kind: 'image', spoiler: null, source },
          })),
          next_batch: null,
        }),
      },
    },
  } as unknown as CoreClient;
  const stop = startImageSearch(core, owner, () => [
    { room_id: room, state: 'joined' } as RoomListItemView,
  ]);
  try {
    const service = imageSearch()!;
    service.update({ enabled: true });
    await vi.waitFor(() => expect(vision.ready).toBe(true));
    expect(vision.count).toBe(1018);
    await service.run(true);
    expect(vision).toMatchObject({ status: 'partial', count: 1019, skipped: 7 });
    expect(fetchMedia).toHaveBeenCalledTimes(8);
    fetchMedia.mockClear();
    await service.run(false);
    expect(fetchMedia).not.toHaveBeenCalled();
    recovered = true;
    sources.push('new');
    await service.run(true);
    expect(fetchMedia.mock.calls[0][0]).toBe('new');
    expect(vision).toMatchObject({ status: 'partial', count: 1026, skipped: 1 });
    sources.push('model');
    await service.run(true);
    expect(vision).toMatchObject({ status: 'modelError', count: 1026 });
  } finally {
    stop();
    localStorage.removeItem('zobel.vision:' + owner);
  }
});
