import type { Rpc, SearchHitView, TimelineItemView } from '#src/generated/protocol';
import { EMPTY_SEARCH_FILTER, searchMessages } from '#lib/core/api/search.svelte.js';
import { dateKey } from '../memories/album.js';

type Counter = Map<string, number>;
function add(map: Counter, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}
export function best(map: Counter, limit: number) {
  return [...map].sort((a, b) => b[1] - a[1]).slice(0, limit);
}
const filler = new Set(
  'aber also auch dann dass deine dich einfach einen eine einer habe hast hier kann kein machen mein meine mich noch oder schon sich sind über wenn wird weil this that have from will been with there just your http https'.split(
    ' '
  )
);
export class Report {
  sent = 0;
  received = 0;
  hours = Array<number>(24).fill(0);
  days: Counter = new Map();
  chats: Counter = new Map();
  emoji: Counter = new Map();
  words: Counter = new Map();
  voices = 0;
  seconds = 0;
  photo: { room: string; event: string; count: number } | null = null;
  seen = new Set<string>();
  add(h: SearchHitView, owner: string, chat: string) {
    if (this.seen.has(h.event_id)) return;
    this.seen.add(h.event_id);
    if (h.sender === owner) this.sent++;
    else this.received++;
    const date = new Date(h.origin_server_ts);
    this.hours[date.getHours()]++;
    add(this.days, dateKey(date));
    add(this.chats, chat);
    const text = h.body.replace(/https?:\/\/\S+/gu, '');
    for (const emoji of text.match(
      /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu
    ) ?? [])
      add(this.emoji, emoji);
    for (const word of text.toLowerCase().match(/\p{L}{4,35}/gu) ?? [])
      if (!filler.has(word)) add(this.words, word);
  }
  media(id: string, room: string, seconds: number, reactions: number) {
    if (!this.seen.has(id)) return;
    if (seconds > 0) {
      this.voices++;
      this.seconds += seconds;
    }
    if (reactions > (this.photo?.count ?? 0)) this.photo = { room, event: id, count: reactions };
  }
}

// The text index has no durations or reactions. Only count details seen in selected
// conversations while the app is running. Nothing in this cache can make a hidden hit visible.
const extras = new Map<string, { room: string; seconds: number; reactions: number }>();
let mediaOwner: string | null = null;
export function observeMedia(
  owner: string | null,
  rooms: readonly string[],
  room: string,
  items: readonly TimelineItemView[]
) {
  if (mediaOwner !== owner) {
    extras.clear();
    mediaOwner = owner;
  }
  if (!owner || !rooms.includes(room)) return;
  for (const item of items) {
    const c = item.content;
    if (!item.event_id) continue;
    if (c.kind === 'redacted') {
      extras.delete(item.event_id);
      continue;
    }
    const seconds = c.kind === 'audio' && c.voice ? (c.duration_ms ?? 0) / 1000 : 0;
    const reactions =
      c.kind === 'image' ? item.reactions.reduce((sum, r) => sum + r.senders.length, 0) : 0;
    if (seconds || reactions) extras.set(item.event_id, { room, seconds, reactions });
    else extras.delete(item.event_id);
  }
  while (extras.size > 10000) {
    const first = extras.keys().next();
    if (first.done) break;
    extras.delete(first.value);
  }
}
export async function wrapped(
  rpc: Rpc,
  owner: string,
  rooms: string[],
  year: number,
  month: number,
  chat: (id: string) => string,
  alive: () => boolean,
  progress: (count: number) => void
) {
  const report = new Report();
  if (!rooms.length) return report;
  const start = new Date(year, month ? month - 1 : 0, 1).getTime();
  const end = new Date(year, month || 12, 1).getTime();
  const filter = {
    ...EMPTY_SEARCH_FILTER,
    rooms,
    after_ts: start,
    before_ts: end - 1,
    state_events: false,
  };
  for (let offset = 0; alive();) {
    const { hits } = await searchMessages(rpc, '', { filter, order: 'recent', offset, limit: 100 });
    if (!alive() || !hits.length) break;
    const previous = report.seen.size;
    for (const hit of hits) {
      if (
        rooms.includes(hit.room_id) &&
        hit.origin_server_ts >= start &&
        hit.origin_server_ts < end
      )
        report.add(hit, owner, chat(hit.room_id));
    }
    progress(report.seen.size);
    if (report.seen.size === previous) break;
    offset += hits.length;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (mediaOwner === owner)
    for (const [id, m] of extras)
      if (rooms.includes(m.room)) report.media(id, m.room, m.seconds, m.reactions);
  return report;
}
