/**
 * One person, one chat: chats with the same person on several networks (WhatsApp, Signal,
 * Matrix …), which the reader joins into one. Only the chats' ids are kept, the first being the
 * one whose name and picture stand for the person; synced sealed like the reminders. Nothing
 * changes on the server or for the other side: the chats stay the rooms they are.
 */
import { SvelteMap } from 'svelte/reactivity';

import type { RoomListItemView } from '#src/generated/protocol';
import { isRecord } from '#lib/guards.js';
import { readJson, writeJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';

import { sealing } from '../sealing.svelte.js';
import { networkName, peopleIn } from './network.js';

export interface Person {
  id: string;
  /** At least two, the one that names the person first. */
  rooms: string[];
}

export const PEOPLE_ACCOUNT_DATA_TYPE = 'io.github.lukreaner.zobel.people';
const DOCUMENT_VERSION = 1;
const STORAGE_KEY = 'zobel-people';

/** Keeps well-formed people of two chats and more, and each chat with one person only. */
export function parsePeople(value: unknown): Person[] {
  if (!Array.isArray(value)) return [];
  const taken: string[] = [];
  const people: Person[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !Array.isArray(entry.rooms)) continue;
    const rooms = entry.rooms.filter(
      (roomId, index, all): roomId is string =>
        typeof roomId === 'string' && all.indexOf(roomId) === index && !taken.includes(roomId)
    );
    if (rooms.length < 2) continue;
    taken.push(...rooms);
    people.push({ id: entry.id, rooms });
  }
  return people;
}

const people = new SvelteMap<string, Person>();
const byRoom = $derived(
  new Map([...people.values()].flatMap((person) => person.rooms.map((room) => [room, person])))
);
let account = $state<string | null>(null);

function persist(): void {
  if (account === null) return;
  writeJson(`${STORAGE_KEY}:${account}`, [...people.values()], '[zobel] people not stored');
}

function replaceAll(next: readonly Person[]): void {
  people.clear();
  for (const person of next) people.set(person.id, person);
}

export function usePeopleAccount(userId: string | null): void {
  if (userId === account) return;
  account = userId;
  replaceAll(userId === null ? [] : readJson(`${STORAGE_KEY}:${userId}`, parsePeople, []));
}

export function personOf(roomId: string | null | undefined): Person | undefined {
  return roomId ? byRoom.get(roomId) : undefined;
}

/** Joins chats into one person; fewer than two take the person apart. */
export function joinPerson(rooms: readonly string[], id: string = crypto.randomUUID()): void {
  const others = [...people.values()]
    .filter((person) => person.id !== id)
    .map((person) => ({ ...person, rooms: person.rooms.filter((room) => !rooms.includes(room)) }));
  replaceAll(parsePeople([...others, { id, rooms: [...rooms] }]));
  persist();
}

export function takeApart(id: string): void {
  if (people.delete(id)) persist();
}

/** A chat with one other person: a direct one, or a bridged one, which not all bridges mark so. */
export function isWithOne(room: RoomListItemView): boolean {
  if (room.state !== 'joined' || room.room_kind !== 'text') return false;
  const people = peopleIn(room).length;
  return people === 1 || (people === 0 && room.is_direct && room.direct_targets.length === 1);
}

/** A name as people compare them: without case, accents, emoji and what bridges put behind it. */
export function plainName(name: string): string {
  return name
    .replace(/\s*\((?:whatsapp|signal|telegram|discord|instagram|messenger|wa|matrix)\)\s*$/i, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** How likely two names are one person's: 2 for the same, 1 where one is the other's first name. */
export function likeness(left: string, right: string): number {
  const [a, b] = [plainName(left), plainName(right)];
  if (a === '' || b === '') return 0;
  if (a === b) return 2;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(`${short} `) ? 1 : 0;
}

/** The chats that could be the same person's as this one, the likeliest first. */
export function candidatesFor(
  room: RoomListItemView,
  rooms: readonly RoomListItemView[]
): { room: RoomListItemView; score: number }[] {
  return rooms
    .filter((entry) => entry.room_id !== room.room_id && isWithOne(entry))
    .map((entry) => {
      const alike = likeness(room.display_name, entry.display_name);
      // Two chats with one name on one network are more often two people.
      return {
        room: entry,
        score: alike > 0 && networkName(entry) !== networkName(room) ? alike : 0,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.room.latest_event?.timestamp ?? 0) - (a.room.latest_event?.timestamp ?? 0)
    );
}

function latest(room: RoomListItemView | undefined): number {
  return room?.latest_event?.timestamp ?? 0;
}

interface Row {
  roomId: string;
  room?: RoomListItemView;
  /** The chats a joined row stands for. */
  joined?: readonly string[];
}

/**
 * One row for each person, where the first of their chats stood: it opens the chat that is open
 * already, or the one with the newest message, whose text it shows under the person's name.
 */
export function joinRows<R extends Row>(
  rows: readonly R[],
  open: string | null,
  byId: (roomId: string) => RoomListItemView | undefined
): R[] {
  if (people.size === 0) return [...rows];
  const done: string[] = [];
  return rows.flatMap((row): R[] => {
    const person = personOf(row.roomId);
    if (!person) return [row];
    if (done.includes(person.id)) return [];
    done.push(person.id);
    const theirs = person.rooms.filter((roomId) => byId(roomId)?.state === 'joined');
    if (theirs.length < 2) return [row];
    const newest = theirs.reduce((best, id) => (latest(byId(id)) > latest(byId(best)) ? id : best));
    const target = open !== null && theirs.includes(open) ? open : newest;
    const face = byId(theirs[0]);
    const room = byId(target);
    if (!face || !room) return [row];
    return [
      {
        ...row,
        roomId: target,
        key: `person/${person.id}`,
        joined: theirs,
        room: {
          ...room,
          display_name: face.display_name,
          display_avatar_url: face.display_avatar_url,
          group_members: face.group_members,
          latest_event: byId(newest)?.latest_event ?? null,
        },
      },
    ];
  });
}

/** Carries the people to the reader's other devices. */
export const peopleDocument: SyncedDocument = {
  eventType: PEOPLE_ACCOUNT_DATA_TYPE,
  sealed: true,
  enabled: () => sealing.possible,

  snapshot: () => ({ content: { v: DOCUMENT_VERSION, people: [...people.values()] } }),

  adopt(content, firstSync) {
    if (!isRecord(content) || content.v !== DOCUMENT_VERSION) return people.size === 0;
    const next = parsePeople(content.people);
    replaceAll(firstSync ? parsePeople([...next, ...people.values()]) : next);
    persist();
    return true;
  },
};
