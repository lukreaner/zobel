import type { RoomAttachmentView, RoomListItemView, SearchFilter } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { mediaPreviewSettings } from '#lib/settings/media-previews.svelte.js';
import { pictureKey, similarity, MAX_LOCAL, type Index } from './vectors';

export type Picture = {
  key: string;
  room: string;
  event: string;
  sender: string;
  time: number;
  content: Extract<RoomAttachmentView['content'], { kind: 'image' }>;
};

export function visibleRoom(room: RoomListItemView | undefined) {
  return (
    room?.state === 'joined' && room.room_kind !== 'space' && mediaPreviewSettings.shownIn(room)
  );
}

async function picture(room: string, item: RoomAttachmentView): Promise<Picture | null> {
  const { content } = item;
  if (content.kind !== 'image' || content.spoiler !== null || !item.event_id.startsWith('$'))
    return null;
  const key = await pictureKey(room, item.event_id, item.gallery_index, content.source);
  return { key, room, event: item.event_id, sender: item.sender, time: item.timestamp, content };
}

// Read the local search index, which already excludes ignored senders and redactions.
// Only actual indexing downloads media. A synced reader just needs the event metadata.
export async function catalogue(
  core: CoreClient,
  rooms: readonly RoomListItemView[],
  active: () => boolean
) {
  const found: Picture[] = [];
  for (const room of rooms) {
    if (!active() || found.length >= MAX_LOCAL) break;
    if (!visibleRoom(room)) continue;
    let from: string | null = null;
    do {
      const page = await core.rpc.rooms.attachments({
        room_id: room.room_id,
        kind: 'media',
        limit: 100,
        from,
      });
      if (!active()) return [];
      const items = await Promise.all(page.items.map((item) => picture(room.room_id, item)));
      for (const row of items) if (row) found.push(row);
      if (page.next_batch === from) break;
      from = page.next_batch;
    } while (from !== null && active() && found.length < MAX_LOCAL);
  }
  return found.sort((a, b) => b.time - a.time).slice(0, MAX_LOCAL);
}

// A semantic match must never silently widen a structured search.
export function supportsFilter(f: SearchFilter) {
  return (
    !f.mentions.length &&
    !f.not_mentions.length &&
    !f.phrases.length &&
    !f.exclude.length &&
    f.pinned === null &&
    f.in_thread === null &&
    f.pattern === null &&
    f.state_events !== true &&
    (!f.has.length || f.has.includes('image')) &&
    !f.not_has.includes('image')
  );
}

type Searchable = Pick<Picture, 'room' | 'sender' | 'time'> & {
  content: { filename: string; mime: string | null };
};
export function matchesFilter(row: Searchable, f: SearchFilter) {
  const type = (kind: string) => {
    const ext = kind.replace(/^\./, '').toLowerCase();
    return (
      row.content.filename.toLowerCase().endsWith('.' + ext) ||
      row.content.mime
        ?.toLowerCase()
        .split(';')[0]
        .endsWith('/' + ext)
    );
  };
  return (
    (!f.rooms.length || f.rooms.includes(row.room)) &&
    !f.not_rooms.includes(row.room) &&
    (!f.senders.length || f.senders.includes(row.sender)) &&
    !f.not_senders.includes(row.sender) &&
    (f.after_ts === null || row.time >= f.after_ts) &&
    (f.before_ts === null || row.time <= f.before_ts) &&
    (!f.file_types.length || f.file_types.some(type)) &&
    !f.not_file_types.some(type)
  );
}

export function rank(
  rows: Picture[],
  index: Index,
  query: Float32Array,
  filter: SearchFilter,
  threshold: number
) {
  if (!supportsFilter(filter)) return [];
  const hits: { row: Picture; score: number }[] = [];
  for (const row of rows) {
    const vector = index.get(row.key);
    if (!vector || !matchesFilter(row, filter)) continue;
    const score = similarity(query, vector.data);
    if (score >= threshold) hits.push({ row, score });
  }
  return hits.sort((a, b) => b.score - a.score || b.row.time - a.row.time).map((hit) => hit.row);
}
