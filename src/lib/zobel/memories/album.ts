import type { RoomListItemView, Rpc, SearchHitView } from '#src/generated/protocol';
import { EMPTY_SEARCH_FILTER, searchMessages } from '#lib/core/api/search.svelte.js';

export interface Choices {
  people: string[];
  hidden: string[];
}

export function parseChoices(value: unknown): Choices {
  const valid = (list: unknown, prefix: string) =>
    Array.isArray(list)
      ? [
          ...new Set(
            list.filter((id): id is string => typeof id === 'string' && id.startsWith(prefix))
          ),
        ]
      : [];
  const data = value as Partial<Choices> | null;
  return { people: valid(data?.people, '@'), hidden: valid(data?.hidden, '$') };
}

export interface Contact {
  id: string;
  name: string;
  rooms: string[];
}

// A person can have multiple DMs. A group or a room with ambiguous membership
// must never be treated as a conversation with just the selected person.
export function contacts(
  rooms: readonly RoomListItemView[],
  owner: string,
  ignored: readonly string[]
) {
  const result = new Map<string, Contact>();
  const skip = new Set([owner, ...ignored]);
  for (const room of rooms) {
    if (
      room.state !== 'joined' ||
      !room.is_direct ||
      room.is_tombstoned ||
      room.room_kind !== 'text' ||
      room.direct_targets.length !== 1
    )
      continue;
    const id = room.direct_targets[0];
    if (
      !id ||
      skip.has(id) ||
      room.group_members.some((person) => person.user_id !== id && person.user_id !== owner)
    )
      continue;
    const entry = result.get(id) ?? { id, name: room.display_name || id, rooms: [] };
    entry.rooms.push(room.room_id);
    result.set(id, entry);
  }
  return [...result.values()];
}

export function dateKey(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
}

export function calendarDay(value: string): Date | undefined {
  const day = new Date(value + 'T12:00:00');
  return Number.isFinite(day.getTime()) && dateKey(day) === value ? day : undefined;
}

// Local calendar arithmetic. Midnight-to-midnight is not always 24 hours.
export function dayRange(date: Date) {
  const y = date.getFullYear(),
    m = date.getMonth(),
    d = date.getDate();
  return { after_ts: new Date(y, m, d).getTime(), before_ts: new Date(y, m, d + 1).getTime() - 1 };
}

export function anniversaries(today: Date): Date[] {
  const year = today.getFullYear(),
    month = today.getMonth(),
    day = today.getDate();
  const dates = [new Date(year, month - 1, Math.min(day, new Date(year, month, 0).getDate()), 12)];
  for (let n = 1; n <= 10; n++) {
    const prior = new Date(year - n, month, day, 12);
    if (prior.getMonth() === month) dates.push(prior);
  }
  return dates;
}

export type Trip =
  | { mode: 'anniversary' }
  | { mode: 'date'; day: Date }
  | { mode: 'shuffle'; previous?: Date };
export type Moment = Pick<
  SearchHitView,
  'event_id' | 'room_id' | 'sender' | 'origin_server_ts' | 'body'
> & { person: string };
export type Chapter = { day: Date; moments: Moment[] };

interface AlbumRequest {
  owner: string;
  people: readonly Contact[];
  hidden: readonly string[];
  excluded: string[];
  trip: Trip;
  today: Date;
  active: () => boolean;
}

export async function collect(rpc: Rpc, request: AlbumRequest): Promise<Chapter[]> {
  const { owner, people, hidden, excluded, trip, today, active } = request;
  const allowed = new Map(
    people.flatMap((person) => person.rooms.map((room) => [room, person.id] as const))
  );
  if (!allowed.size || !active()) return [];
  const seen = new Set(hidden);
  const end = dayRange(today).after_ts - 1;
  async function find(
    after_ts: number,
    before_ts: number,
    limit: number,
    order: 'oldest' | 'recent' = 'oldest'
  ) {
    if (!active() || after_ts < 0 || before_ts > end || after_ts > before_ts) return [];
    const { hits } = await searchMessages(rpc, '', {
      filter: {
        ...EMPTY_SEARCH_FILTER,
        rooms: [...allowed.keys()],
        senders: [owner, ...people.map((p) => p.id)],
        not_mentions: excluded,
        after_ts,
        before_ts,
        not_has: ['audio', 'file', 'image', 'video', 'poll', 'link'],
        state_events: false,
      },
      order,
      limit,
      context: 0,
    });
    const candidates: Moment[] = [];
    for (const { event_id, room_id, sender, origin_server_ts, body } of hits) {
      const person = allowed.get(room_id);
      if (
        !person ||
        (sender !== owner && sender !== person) ||
        seen.has(event_id) ||
        !event_id.startsWith('$') ||
        !(origin_server_ts >= after_ts && origin_server_ts <= before_ts)
      )
        continue;
      // Do not surface quoted replies, explicit handles, links or likely access codes.
      const text = body.trim();
      if (text.length < 3 || text.length > 600 || /@|https?:|matrix:|^>|\|\||\d{5,}/im.test(text))
        continue;
      candidates.push({ event_id, room_id, sender, origin_server_ts, body: text, person });
    }
    return candidates;
  }

  let days: Date[];
  if (trip.mode === 'shuffle') {
    // Seek a random day in the available history without scanning all messages.
    const first = (await find(0, end, 30))[0];
    if (!first || !active()) return [];
    const start = first.origin_server_ts;
    const pivot = start + Math.floor(Math.random() * (end - start));
    const pick =
      (await find(pivot, end, 30))[0] ?? (await find(start, pivot, 30, 'recent'))[0] ?? first;
    let chosen = pick;
    if (trip.previous && dateKey(new Date(pick.origin_server_ts)) === dateKey(trip.previous)) {
      const range = dayRange(trip.previous);
      chosen =
        first.origin_server_ts < range.after_ts
          ? first
          : ((await find(range.before_ts + 1, end, 30))[0] ?? pick);
    }
    days = [new Date(chosen.origin_server_ts)];
  } else days = trip.mode === 'date' ? [trip.day] : anniversaries(today);
  const chapters: Chapter[] = [];
  for (const day of days) {
    if (!active()) return [];
    const { after_ts, before_ts } = dayRange(day);
    const candidates = await find(after_ts, before_ts, 100);
    if (!active()) return [];
    // Give each conversation a turn before picking another excerpt from it.
    const represented = new Set<string>();
    const moments: Moment[] = [];
    // Prefer a complete thought over the first short acknowledgement of a day.
    const weight = (moment: Moment) => Math.min(moment.body.length, 60);
    candidates.sort((a, b) => weight(b) - weight(a));
    for (const candidate of candidates) {
      if (moments.length >= 3) break;
      if (seen.has(candidate.event_id) || represented.has(candidate.person)) continue;
      represented.add(candidate.person);
      moments.push(candidate);
      seen.add(candidate.event_id);
    }
    for (const candidate of candidates) {
      if (moments.length >= 3) break;
      if (!seen.has(candidate.event_id)) {
        moments.push(candidate);
        seen.add(candidate.event_id);
      }
    }
    if (moments.length)
      chapters.push({
        day,
        moments: moments.sort((a, b) => a.origin_server_ts - b.origin_server_ts),
      });
  }
  return chapters;
}
