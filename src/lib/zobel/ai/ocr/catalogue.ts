import type { CoreClient } from '#lib/core/client.svelte.js';
import type { RoomAttachmentView, RoomListItemView } from '#src/generated/protocol';
import { visibleRoom } from '../vision/catalogue';
import { pictureKey } from '../vision/vectors';
import { documentFormat, BYTE_LIMIT } from './documents';
import { LOCAL_LIMIT } from './index';

type Media = Extract<RoomAttachmentView['content'], { kind: 'image' | 'file' }>;
export type Source = {
  key: string;
  room: string;
  event: string;
  sender: string;
  time: number;
  content: Media;
  format: ReturnType<typeof documentFormat>;
};

export async function source(room: string, item: RoomAttachmentView): Promise<Source | null> {
  const { content } = item;
  if (!item.event_id.startsWith('$') || (content.kind !== 'image' && content.kind !== 'file'))
    return null;
  if (
    content.kind === 'image' &&
    (content.spoiler !== null || (content.width ?? 0) * (content.height ?? 0) > 40000000)
  )
    return null;
  const format = content.kind === 'file' ? documentFormat(content.filename, content.mime) : null;
  if (content.kind === 'file' && (!format || (content.size ?? 0) > BYTE_LIMIT)) return null;
  const key = await pictureKey(room, item.event_id, item.gallery_index, content.source);
  return {
    key,
    room,
    event: item.event_id,
    sender: item.sender,
    time: item.timestamp,
    content,
    format,
  };
}

// A second device only needs the locally visible attachment catalogue, never the originals.
export async function catalogue(
  core: CoreClient,
  rooms: readonly RoomListItemView[],
  active: () => boolean
) {
  const found: Source[] = [];
  for (const room of rooms) {
    if (!active() || found.length >= LOCAL_LIMIT) break;
    if (!visibleRoom(room)) continue;
    for (const kind of ['file', 'media'] as const) {
      let from: string | null = null;
      do {
        const page = await core.rpc.rooms.attachments({
          room_id: room.room_id,
          kind,
          from,
          limit: 100,
        });
        if (!active()) return [];
        const rows = await Promise.all(page.items.map((item) => source(room.room_id, item)));
        for (const row of rows) if (row) found.push(row);
        if (page.next_batch === from) break;
        from = page.next_batch;
      } while (from !== null && active() && found.length < LOCAL_LIMIT);
    }
  }
  return found.sort((a, b) => b.time - a.time).slice(0, LOCAL_LIMIT);
}
