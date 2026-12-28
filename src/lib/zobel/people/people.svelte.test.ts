// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

import { networkName } from './network';
import {
  candidatesFor,
  chatTabs,
  mergePeople,
  privateNote,
  saveNote,
  toggleTab,
  isWithOne,
  joinPerson,
  joinRows,
  likeness,
  parsePeople,
  peopleDocument,
  personOf,
  takeApart,
  usePeopleAccount,
} from './people.svelte.js';

const room = (
  id: string,
  name: string,
  network: string | null,
  timestamp = 1,
  more: Partial<RoomListItemView> = {}
) =>
  ({
    room_id: id,
    display_name: name,
    display_avatar_url: null,
    group_members: [],
    state: 'joined',
    room_kind: 'text',
    is_direct: true,
    direct_targets: ['@x'],
    bridge: network === null ? null : { network, avatar_url: null },
    latest_event: { timestamp, body: `from ${id}` },
    ...more,
  }) as unknown as RoomListItemView;

const wa = room('!wa', 'Lena Meier', 'WhatsApp', 5);
const signal = room('!si', 'Lena Meier 🌸', 'Signal', 9);
const matrix = room('!mx', 'Lena', null, 2);
const paul = room('!pa', 'Paul', 'Signal', 7);
const rooms = [paul, signal, wa, matrix];
const byId = (id: string) => rooms.find((entry) => entry.room_id === id);
const rows = rooms.map((entry) => ({ roomId: entry.room_id, room: entry, key: entry.room_id }));

beforeEach(() => {
  localStorage.clear();
  usePeopleAccount(null);
  usePeopleAccount('@me');
});

test('names are compared without emoji, accents and what bridges add', () => {
  expect(likeness('Lena Meier 🌸', 'léna meier (WA)')).toBe(2);
  expect(likeness('Lena', 'Lena Meier')).toBe(1);
  expect(likeness('Lena', 'Lenard')).toBe(0);
  expect(likeness('Jo', 'Jo Meier')).toBe(0);
  expect(likeness('🌸', '🌸')).toBe(0);
});

test('the likeliest chats of the same person come first, on other networks only', () => {
  const twin = room('!tw', 'Lena Meier', 'WhatsApp', 99);
  expect(
    candidatesFor(wa, [...rooms, twin]).map(({ room: entry, score }) => [entry.room_id, score])
  ).toEqual([
    ['!si', 2],
    ['!mx', 1],
    ['!tw', 0],
    ['!pa', 0],
  ]);
});

test('a chat with one other person counts, bots aside, however the bridge marks it', () => {
  const member = (user_id: string) => ({ user_id, name: null, avatar_url: null });
  const chat = (...users: string[]) =>
    room('!g', 'G', null, 1, {
      is_direct: false,
      direct_targets: [],
      group_members: users.map(member),
    });
  expect(isWithOne(chat('@whatsapp_49170:me.org'))).toBe(true);
  expect(isWithOne(chat('@whatsapp_49170:me.org', '@whatsappbot:me.org'))).toBe(true);
  expect(isWithOne(chat('@anna:me.org', '@paul:me.org'))).toBe(false);
  expect(isWithOne(chat())).toBe(false);
  expect(isWithOne(matrix)).toBe(true);
  // The network shows in the account's name where the bridge has not said it.
  expect(networkName(chat('@whatsapp_49170:me.org'))).toBe('WhatsApp');
  expect(networkName(chat('@signal_ab-cd:me.org', '@signalbot:me.org'))).toBe('Signal');
  expect(networkName(chat('@anna:me.org'))).toBe('Matrix');
  expect(networkName(wa)).toBe('WhatsApp');
});

test('joined chats are one row: the person’s name, the newest message, the chat that has it', () => {
  joinPerson(['!wa', '!si', '!mx'], 'lena');
  const [first, second, ...rest] = joinRows(rows, null, byId);
  expect(first.roomId).toBe('!pa');
  expect(rest).toEqual([]);
  expect(second).toMatchObject({ roomId: '!si', joined: ['!wa', '!si', '!mx'] });
  expect(second.room).toMatchObject({
    display_name: 'Lena Meier',
    latest_event: { body: 'from !si' },
  });
  // With one of them open the row stays on it.
  expect(joinRows(rows, '!mx', byId)[1]).toMatchObject({
    roomId: '!mx',
    room: { latest_event: { body: 'from !si' } },
  });
});

test('a chat is one person’s only, and a person of one chat is none', () => {
  joinPerson(['!wa', '!si'], 'one');
  joinPerson(['!si', '!mx'], 'two');
  expect(personOf('!wa')).toBeUndefined();
  expect(personOf('!si')?.id).toBe('two');
  takeApart('two');
  expect(personOf('!si')).toBeUndefined();
  expect(joinRows(rows, null, byId)).toEqual(rows);
});

test('people are kept per account and synced', () => {
  joinPerson(['!wa', '!si'], 'lena');
  const { content } = peopleDocument.snapshot();
  usePeopleAccount('@other');
  expect(personOf('!wa')).toBeUndefined();
  expect(peopleDocument.adopt(content)).toBe(true);
  expect(personOf('!wa')?.rooms).toEqual(['!wa', '!si']);
  usePeopleAccount('@me');
  expect(personOf('!si')?.id).toBe('lena');
  expect(parsePeople([{ id: 'x', rooms: ['!a', '!a', 3] }, null])).toEqual([]);
});

test('preferred network wins when opening the chat, explicit switches win while open', () => {
  joinPerson(['!wa', '!si'], 'lena', { preferred: '!wa', foldDuplicates: true });
  const row = joinRows(rows, null, byId)[1];
  expect(row.roomId).toBe('!wa');
  expect(row.room.latest_event?.body).toBe('from !si');
  expect(joinRows(rows, '!si', byId)[1].roomId).toBe('!si');
  joinPerson(['!si', '!mx'], 'lena');
  expect(personOf('!si')?.preferred).toBeUndefined();
  expect(personOf('!si')?.foldDuplicates).toBe(true);
});

test('private notes and explicit tabs follow encrypted account data and survive unjoining', () => {
  joinPerson(['!wa', '!si'], 'lena', { preferred: '!si' });
  saveNote('!wa', 'Birthday in May');
  toggleTab('!si');
  const { content } = peopleDocument.snapshot();
  expect(peopleDocument.sealed).toBe(true);
  usePeopleAccount('@other');
  expect(privateNote('!wa')).toBe('');
  expect(chatTabs()).toEqual([]);
  peopleDocument.adopt(content);
  expect(privateNote('!wa')).toBe('Birthday in May');
  expect(chatTabs()).toEqual(['!si']);
  expect(personOf('!wa')?.preferred).toBe('!si');
  takeApart('lena');
  expect(privateNote('!wa')).toBe('Birthday in May');
  usePeopleAccount('@me');
  expect(privateNote('!wa')).toBe('Birthday in May');
});

test('independent edits merge without resurrecting deleted notes or tabs', () => {
  const base = { notes: { '!wa': 'old', '!si': 'original' }, tabs: ['!wa', '!si'] };
  const local = { notes: { '!si': 'original', '!pa': 'new' }, tabs: ['!si', '!mx'] };
  const remote = { notes: { '!wa': 'old', '!si': 'edited' }, tabs: ['!wa', '!pa'] };
  const merged = mergePeople(base, local, remote);
  expect(merged.notes).toEqual({ '!pa': 'new', '!si': 'edited' });
  expect(merged.tabs).toEqual(['!pa', '!mx']);
});
