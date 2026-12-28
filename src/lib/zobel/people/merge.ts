/**
 * Puts the messages of a person's other chats among those of the open one, by time. The open
 * chat's own list stays as it is, in its server's order, and everything that reads it (receipts,
 * the unread line, jumps) goes on without the others: they come in as rows without an event id,
 * and `foreignOf` says what they stand for.
 */
import type { TimelineItemView } from '#src/generated/protocol';

export interface Foreign {
  roomId: string;
  item: TimelineItemView;
}

export interface OtherHistory {
  roomId: string;
  items: readonly TimelineItemView[];
  /** Whether nothing older is left to load. */
  complete: boolean;
  foldDuplicates?: boolean;
}

const foreign = new WeakMap<TimelineItemView, Foreign>();
const rows = new WeakMap<TimelineItemView, TimelineItemView>();

export function foreignOf(item: TimelineItemView): Foreign | undefined {
  return foreign.get(item);
}

const SHOWN: readonly string[] = [
  'message',
  'image',
  'video',
  'audio',
  'file',
  'gallery',
  'sticker',
  'location',
  'live_location',
  'poll',
  'redacted',
  'unable_to_decrypt',
];

export function isShown(item: TimelineItemView): boolean {
  return SHOWN.includes(item.content.kind) && item.thread_root === null;
}

/** The row an item of another chat gets here: the same one each time, so it is drawn once. */
function rowOf(roomId: string, item: TimelineItemView): TimelineItemView {
  const known = rows.get(item);
  if (known) return known;
  const row: TimelineItemView = {
    ...item,
    id: `${roomId}|${item.id}`,
    event_id: null,
    transaction_id: null,
    send_state: null,
    read_by: [],
    read_timestamps: {},
  };
  rows.set(item, row);
  foreign.set(row, { roomId, item });
  return row;
}

// Hide only copies from a different network, never a repeated message in one chat.
// Preserve the open room's real rows so jumps, receipts and actions still address it.
const COPY_WINDOW = 2 * 60 * 1000;

function copyKey(item: TimelineItemView): string | null {
  if (
    item.is_own ||
    !item.event_id ||
    item.in_reply_to ||
    item.thread_root ||
    item.reactions.length ||
    item.thread_summary ||
    item.redacted_on_ban
  )
    return null;
  const content = item.content;
  if (content.kind === 'message' && !content.edited && content.body.trim().length >= 8) {
    return JSON.stringify(['text', content.msgtype, content.body]);
  }
  if (content.kind === 'image' && !content.edited && content.spoiler === null) {
    // Bridge uploads may have distinct MXCs. Require multiple independent attributes
    // for a match, never a file name or dimensions alone.
    const image =
      content.blurhash && content.size && content.width && content.height
        ? [content.blurhash, content.size, content.width, content.height]
        : content.source;
    if (image) return JSON.stringify(['image', image, content.caption, content.alt]);
  }
  return null;
}

function distinctCopies(
  own: readonly TimelineItemView[],
  others: TimelineItemView[]
): TimelineItemView[] {
  const seen = new Map<string, { time: number; room: string | null }[]>();
  function keep(item: TimelineItemView, room: string | null): boolean {
    const key = copyKey(item);
    if (!key) return true;
    const matches = seen.get(key) ?? [];
    if (
      room &&
      matches.some(
        (copy) => copy.room !== room && Math.abs(copy.time - item.timestamp) <= COPY_WINDOW
      )
    )
      return false;
    matches.push({ time: item.timestamp, room });
    seen.set(key, matches);
    return true;
  }
  for (const item of own) keep(item, null);
  return others.filter((row) => {
    const source = foreignOf(row);
    return !source || keep(source.item, source.roomId);
  });
}

/** When the oldest message that is loaded was sent. */
export function oldestOf(items: readonly TimelineItemView[]): number {
  return items.find((item) => item.event_id !== null)?.timestamp ?? Infinity;
}

/**
 * The open chat's items with the others' among them. Where one of the histories is not loaded
 * any further back, the others stop too: what is missing there must not look as if nobody had
 * written.
 */
export function mergeHistories(
  own: readonly TimelineItemView[],
  ownComplete: boolean,
  others: readonly OtherHistory[]
): TimelineItemView[] {
  const from = Math.max(
    ownComplete ? -Infinity : oldestOf(own),
    ...others.map((other) => (other.complete ? -Infinity : oldestOf(other.items)))
  );
  const rows = others
    .flatMap(({ roomId, items }) =>
      items
        .filter((item) => isShown(item) && item.timestamp >= from)
        .map((item) => rowOf(roomId, item))
    )
    .sort((a, b) => a.timestamp - b.timestamp);
  const pending = others.some((history) => history.foldDuplicates)
    ? distinctCopies(own, rows)
    : rows;
  if (pending.length === 0) return [...own];

  const merged: TimelineItemView[] = [];
  let next = 0;
  for (const item of own) {
    // The line of what is unread and the start of the chat have no time of their own.
    const timed = item.event_id !== null || item.transaction_id !== null;
    if (timed) {
      while (next < pending.length && pending[next].timestamp < item.timestamp) {
        merged.push(pending[next]);
        next += 1;
      }
    }
    merged.push(item);
  }
  return [...merged, ...pending.slice(next)];
}
