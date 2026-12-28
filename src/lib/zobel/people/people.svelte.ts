/**
 * One person, one chat: chats with the same person on several networks (WhatsApp, Signal,
 * Matrix …), which the reader joins into one. The first chat gives the person their name and picture.
 * Private notes, network preferences and explicit chat tabs sync sealed like the reminders. Nothing
 * changes on the server or for the other side: the chats stay the rooms they are.
 */
import { SvelteMap } from 'svelte/reactivity';

import type { RoomListItemView } from '#src/generated/protocol';
import { isRecord } from '#lib/guards.js';
import { readJson, writeJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';

import { sealing } from '../sealing.svelte.js';
import { personSheet } from './sheet.svelte.js';
import { networkName, peopleIn } from './network.js';

export interface Person {
  id: string;
  /** At least two, the one that names the person first. */
  rooms: string[];
  preferred?: string;
  foldDuplicates?: boolean;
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
    if (people.some((person) => person.id === entry.id)) continue;
    taken.push(...rooms);
    people.push({
      id: entry.id,
      rooms,
      ...(typeof entry.preferred === 'string' && rooms.includes(entry.preferred)
        ? { preferred: entry.preferred }
        : {}),
      ...(entry.foldDuplicates === true ? { foldDuplicates: true } : {}),
    });
  }
  return people;
}

export const NOTE_LIMIT = 1000;

interface PeopleData {
  v: number;
  people: Person[];
  tabs: string[];
  notes: Record<string, string>;
}

function dataOf(value: unknown): PeopleData {
  const data = isRecord(value) ? value : {};
  const notes = isRecord(data.notes) ? Object.entries(data.notes) : [];
  return {
    v: DOCUMENT_VERSION,
    // Older versions stored just the people array locally.
    people: parsePeople(Array.isArray(value) ? value : data.people),
    tabs: Array.isArray(data.tabs)
      ? [
          ...new Set(
            data.tabs.filter((id): id is string => typeof id === 'string' && id.startsWith('!'))
          ),
        ]
      : [],
    notes: Object.fromEntries(
      notes.flatMap(([room, text]) =>
        room.startsWith('!') && typeof text === 'string' && text.trim()
          ? [[room, text.slice(0, NOTE_LIMIT)]]
          : []
      )
    ),
  };
}

// A change on another device to one chat must not replace unrelated offline edits.
function mergeEntries<T>(
  base: Map<string, T>,
  local: Map<string, T>,
  remote: Map<string, T>
): Map<string, T> {
  const result = new SvelteMap(remote);
  for (const [id, value] of local) {
    if (JSON.stringify(value) !== JSON.stringify(base.get(id))) result.set(id, value);
  }
  for (const id of base.keys()) if (!local.has(id)) result.delete(id);
  return result;
}

export function mergePeople(base: unknown, local: unknown, remote: unknown): PeopleData {
  const [a, b, c] = [base, local, remote].map(dataOf);
  const peopleById = (data: PeopleData) =>
    new SvelteMap(data.people.map((person) => [person.id, person]));
  const tabsById = (data: PeopleData) => new SvelteMap(data.tabs.map((id) => [id, id]));
  const notesById = (data: PeopleData) => new SvelteMap(Object.entries(data.notes));
  return {
    v: DOCUMENT_VERSION,
    people: parsePeople([...mergeEntries(peopleById(a), peopleById(b), peopleById(c)).values()]),
    tabs: [...mergeEntries(tabsById(a), tabsById(b), tabsById(c)).values()],
    notes: Object.fromEntries(mergeEntries(notesById(a), notesById(b), notesById(c))),
  };
}

const people = new SvelteMap<string, Person>();
let tabs = $state.raw<readonly string[]>([]);
let notes = $state.raw<Record<string, string>>({});

function snapshot(): PeopleData {
  return { v: DOCUMENT_VERSION, people: [...people.values()], tabs: [...tabs], notes };
}

function load(data: PeopleData): void {
  replaceAll(data.people);
  tabs = data.tabs;
  notes = data.notes;
}

export function chatTabs(): readonly string[] {
  return tabs;
}

export function toggleTab(roomId: string): void {
  tabs = tabs.includes(roomId) ? tabs.filter((id) => id !== roomId) : [...tabs, roomId];
  persist();
}

// Keep notes anchored to the original room so separating chats does not lose them.
export function privateNote(roomId: string): string {
  return notes[roomId] ?? '';
}

export function saveNote(roomId: string, value: string): void {
  const next = { ...notes };
  const trimmed = value.trim().slice(0, NOTE_LIMIT);
  if (trimmed) next[roomId] = trimmed;
  else Reflect.deleteProperty(next, roomId);
  notes = next;
  persist();
}

const byRoom = $derived(
  new Map([...people.values()].flatMap((person) => person.rooms.map((room) => [room, person])))
);
let account = $state<string | null>(null);

function persist(): void {
  if (account === null) return;
  writeJson(`${STORAGE_KEY}:${account}`, snapshot(), '[zobel] people not stored');
}

function replaceAll(next: readonly Person[]): void {
  people.clear();
  for (const person of next) people.set(person.id, person);
}

export function usePeopleAccount(userId: string | null): void {
  if (userId === account) return;
  account = userId;
  personSheet.roomId = null;
  load(userId === null ? dataOf(null) : readJson(`${STORAGE_KEY}:${userId}`, dataOf, dataOf(null)));
}

export function personOf(roomId: string | null | undefined): Person | undefined {
  return roomId ? byRoom.get(roomId) : undefined;
}

/** Joins chats into one person; fewer than two take the person apart. */
export function joinPerson(
  rooms: readonly string[],
  id: string = crypto.randomUUID(),
  options?: Pick<Person, 'preferred' | 'foldDuplicates'>
): void {
  const others = [...people.values()]
    .filter((person) => person.id !== id)
    .map((person) => ({ ...person, rooms: person.rooms.filter((room) => !rooms.includes(room)) }));
  replaceAll(parsePeople([...others, { ...(options ?? people.get(id)), id, rooms: [...rooms] }]));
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
 * already, their preferred chat, or the one with the newest message. The preview stays current.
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
    const preferred =
      person.preferred && theirs.includes(person.preferred) ? person.preferred : newest;
    const target = open !== null && theirs.includes(open) ? open : preferred;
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

  snapshot: () => ({ content: snapshot() }),
  merge: mergePeople,

  adopt(content, firstSync) {
    if (!isRecord(content) || content.v !== DOCUMENT_VERSION)
      return people.size === 0 && !tabs.length && !Object.keys(notes).length;
    load(firstSync ? mergePeople(null, content, snapshot()) : dataOf(content));
    persist();
    return true;
  },
};
