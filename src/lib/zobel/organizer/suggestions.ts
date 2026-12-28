import type { Rpc, SearchHitView } from '#src/generated/protocol';
import { EMPTY_SEARCH_FILTER, searchMessages } from '#lib/core/api/search.svelte.js';
import type { Task } from './books.svelte.js';

const commitment =
  /(?:^|[.!?\s])(?:ich (?:werde|kümmere mich|bringe?|schicke?|rufe?|mache?|melde mich|frage|besorge|erledige|sende|gebe|sage|übernehme)|(?:schick|bring|mach|sag|erledige|geb)e? ich|i(?:['’]ll| will| am going to))\b/iu;

export function detectTasks(
  hits: SearchHitView[],
  own: string,
  direct: Set<string>,
  mentioned: Set<string>
) {
  const spoken = new Set<string>();
  const suggestions: Task[] = [];
  for (const h of hits.slice().sort((a, b) => b.origin_server_ts - a.origin_server_ts)) {
    const mine = h.sender === own;
    const addressed = direct.has(h.room_id) || mentioned.has(h.event_id);
    const question = /[?？]/u.test(h.body);
    const answered = spoken.has(h.room_id);
    if (mine) spoken.add(h.room_id);
    const lane =
      mine && !question && commitment.test(h.body)
        ? 'promise'
        : !mine && question && addressed && !answered
          ? 'question'
          : null;
    if (!lane) continue;
    suggestions.push({
      type: 'task',
      lane,
      room: h.room_id,
      event: h.event_id,
      author: h.sender,
      text: h.body.slice(0, 400),
      at: h.origin_server_ts,
      note: '',
    });
  }
  return suggestions;
}

export async function scanTasks(rpc: Rpc, own: string, rooms: string[], dms: string[]) {
  if (!rooms.length) return [];
  const filter = {
    ...EMPTY_SEARCH_FILTER,
    rooms,
    state_events: false,
    after_ts: Date.now() - 7 * 86400000,
  };
  const scan = (extra: Partial<typeof EMPTY_SEARCH_FILTER>) =>
    searchMessages(rpc, '', { filter: { ...filter, ...extra }, order: 'recent', limit: 100 });
  const [mine, mentions, direct] = await Promise.all([
    scan({ senders: [own] }),
    scan({ mentions: [own] }),
    dms.length ? scan({ rooms: dms }) : { hits: [] },
  ]);
  const unique = new Map(
    [...mine.hits, ...mentions.hits, ...direct.hits].map((hit) => [hit.event_id, hit])
  );
  return detectTasks(
    [...unique.values()],
    own,
    new Set(dms),
    new Set(mentions.hits.map((h) => h.event_id))
  );
}
