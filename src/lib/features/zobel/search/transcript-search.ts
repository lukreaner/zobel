/**
 * Finds voice messages by what was said in them: message search looks through the text of
 * messages, which a voice message has none of, so its transcript is looked through here. A
 * transcript only knows its event; chat, sender and time come from the device's search index,
 * which lists every audio message (`has:audio`).
 */
import type { SearchFilter } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { queryWords } from '../../search/query-words';

export interface TranscriptPlace {
  room: string;
  sender: string;
  sent: number;
}

export interface TranscriptHit extends TranscriptPlace {
  event: string;
  text: string;
}

const PAGE = 100;
/** Enough for years of voice messages, and an end for an index that keeps answering. */
const MAX_PAGES = 40;

const AUDIO: SearchFilter = {
  rooms: [],
  senders: [],
  mentions: [],
  has: ['audio'],
  not_rooms: [],
  not_senders: [],
  not_mentions: [],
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

/** Looks up where the given voice messages are, newest first, until all are found. */
export async function placesOf(
  core: CoreClient,
  events: ReadonlySet<string>,
  active: () => boolean
): Promise<Map<string, TranscriptPlace>> {
  const places = new Map<string, TranscriptPlace>();
  for (let page = 0; page < MAX_PAGES && places.size < events.size && active(); page += 1) {
    const { hits } = await core.rpc.search.messages({
      query: '',
      filter: AUDIO,
      order: 'recent',
      limit: PAGE,
      offset: page * PAGE,
      context: 0,
    });
    for (const hit of hits) {
      if (!events.has(hit.event_id)) continue;
      places.set(hit.event_id, {
        room: hit.room_id,
        sender: hit.sender,
        sent: hit.origin_server_ts,
      });
    }
    if (hits.length < PAGE) break;
  }
  return places;
}

/** Lower case without accents, so "cafe" finds "Café", as the search index has it. */
function folded(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Whether every word begins a word of the text, every phrase is in it and no excluded one. */
export function heard(
  text: string,
  query: string,
  filter: Pick<SearchFilter, 'phrases' | 'exclude'>
): boolean {
  const said = folded(text);
  const begins = (word: string): boolean => {
    for (let at = said.indexOf(word); at !== -1; at = said.indexOf(word, at + 1)) {
      if (at === 0 || !/[\p{L}\p{N}]/u.test(said[at - 1])) return true;
    }
    return false;
  };
  const wanted = queryWords(query)
    .map((word) => folded(word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '');
  if (wanted.length === 0 && filter.phrases.length === 0) return false;
  return (
    wanted.every(begins) &&
    filter.phrases.every((phrase) => said.includes(folded(phrase))) &&
    !filter.exclude.some((word) => begins(folded(word)))
  );
}

/** A search that asks for something a transcript says nothing about finds none of them. */
export function coversTranscripts(filter: SearchFilter): boolean {
  return (
    filter.mentions.length === 0 &&
    filter.not_mentions.length === 0 &&
    filter.pinned === null &&
    filter.in_thread === null &&
    filter.pattern === null &&
    filter.state_events !== true &&
    filter.file_types.length === 0 &&
    (filter.has.length === 0 || filter.has.includes('audio')) &&
    !filter.not_has.includes('audio')
  );
}

export function searchTranscripts(
  transcripts: Iterable<readonly [string, { text: string }]>,
  places: ReadonlyMap<string, TranscriptPlace>,
  query: string,
  filter: SearchFilter
): TranscriptHit[] {
  if (!coversTranscripts(filter)) return [];
  const hits: TranscriptHit[] = [];
  for (const [event, { text }] of transcripts) {
    const place = places.get(event);
    if (!place || !heard(text, query, filter)) continue;
    if (filter.rooms.length > 0 && !filter.rooms.includes(place.room)) continue;
    if (filter.not_rooms.includes(place.room)) continue;
    if (filter.senders.length > 0 && !filter.senders.includes(place.sender)) continue;
    if (filter.not_senders.includes(place.sender)) continue;
    if (filter.after_ts !== null && place.sent < filter.after_ts) continue;
    if (filter.before_ts !== null && place.sent > filter.before_ts) continue;
    hits.push({ event, text, ...place });
  }
  return hits.sort((a, b) => b.sent - a.sent);
}
