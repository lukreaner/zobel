// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import type { CoreClient } from '#lib/core/client.svelte.js';
import type {
  SearchHitView,
  RoomListItemView,
  TimelineItemView,
  Rpc,
} from '#src/generated/protocol';
import { AccountSync } from '#lib/settings/account-sync.svelte.js';
import { sealing } from '../sealing.svelte.js';
import { activeRule, blocked, isScheduled } from '#lib/notifications/quiet.js';
import {
  agenda,
  collections,
  guards,
  styles,
  readStyle,
  useOrganizer,
  type Quiet,
} from './books.svelte.js';
import { PrivateBook } from './private-book.svelte.js';
import { hints, enteredRoom, justSwitched, acknowledgeRoom } from './guard.js';
import { quietState, rulesFor, silenceCall } from './quiet.svelte.js';
import { detectTasks } from './suggestions.js';
import { wrapped, observeMedia, best } from './wrapped.js';

const owner = '@marie:test';
const room = '!room:test';
const profile: Quiet = {
  type: 'quiet',
  name: 'Bed',
  from: '22:00',
  until: '07:00',
  days: [6],
  calls: false,
  direct: false,
  mentions: true,
  repeat: true,
  scheduled: true,
  allowed: [],
  muted: [],
  networks: [],
  hide: false,
};
function hit(id: string, body: string, mine: boolean, when: number): SearchHitView {
  return {
    room_id: room,
    event_id: id,
    sender: mine ? owner : '@ella:test',
    body,
    origin_server_ts: when,
    score: 1,
    context_before: [],
    context_after: [],
    matched: [],
  };
}
afterEach(() => {
  vi.useRealTimers();
  useOrganizer(null);
  sealing.possible = false;
  quietState.rules = [];
  quietState.override = null;
  localStorage.clear();
});
test('merges individual saved items without reviving an offline deletion', () => {
  const valid = (x: unknown): x is string => typeof x === 'string';
  const phone = new PrivateBook('test', valid);
  const mac = new PrivateBook('test', valid);
  phone.use(owner);
  mac.use(owner);
  phone.put('trip', 'Rome');
  const first = phone.document.snapshot().content;
  mac.document.adopt(first, true);
  mac.put('hotel', 'Villa');
  phone.put('trip', null);
  phone.put('train', 'ICE');
  const left = phone.document.snapshot().content;
  const right = mac.document.snapshot().content;
  expect(phone.document.merge).toBeDefined();
  const merged = phone.document.merge?.(first, left, right);
  expect(merged).toEqual(mac.document.merge?.(first, right, left));
  phone.document.adopt(merged);
  mac.document.adopt(merged);
  expect(phone.entries()).toEqual(mac.entries());
  expect(phone.entries()).toEqual([
    { id: 'hotel', value: 'Villa' },
    { id: 'train', value: 'ICE' },
  ]);
  mac.document.adopt(first);
  expect(mac.get('trip')).toBeUndefined();
});
test('local edits survive switching accounts, foreign data is rejected and unsealed uploads are disabled', () => {
  useOrganizer(owner);
  collections.put('box', { type: 'folder', created: 123, name: 'Private' });
  const data = collections.document.snapshot().content;
  expect(collections.document.enabled?.()).toBe(false);
  sealing.possible = true;
  expect(collections.document.enabled?.()).toBe(true);
  useOrganizer('@franz:test');
  expect(collections.document.adopt(data, true)).toBe(false);
  expect(collections.entries()).toEqual([]);
  useOrganizer(owner);
  expect(collections.get('box')).toMatchObject({ name: 'Private' });
  expect(
    collections.document.adopt({
      v: 1,
      owner,
      rows: [{ id: 'box', value: { type: 'folder', name: 12 }, revision: 55 }],
    })
  ).toBe(false);
  expect(collections.get('box')).toMatchObject({ name: 'Private' });
});
test('uses the sealed RPC and restores the collection, calendar binding and attachment on a clean second device', async () => {
  vi.useFakeTimers();
  let copy: unknown = null;
  const setSealedData = vi.fn(({ content }: { content: unknown }) => {
    copy = structuredClone(content);
    return Promise.resolve(null);
  });
  const core = {
    session: { user_id: owner, account_id: 'phone' },
    subscribeEvents: () => () => {},
    rpc: {
      account: {
        sealedData: () => Promise.resolve({ content: copy, state: 'sealed', can_seal: true }),
        setSealedData,
      },
    },
  } as unknown as CoreClient;
  const sync = new AccountSync();
  useOrganizer(owner);
  sealing.possible = true;
  const stop = sync.start(core, [collections.document]);
  await vi.advanceTimersByTimeAsync(0);
  collections.put('m', { type: 'folder', created: 1, name: 'Trip' });
  collections.put('c', {
    type: 'clip',
    folder: 'm',
    room,
    event: '$ticket',
    text: 'Flight',
    at: 10,
    author: 'A',
    files: [{ name: 'a.pdf', mime: 'application/pdf' }],
  });
  collections.put('d', { type: 'calendar', folder: 'm', room, uid: '123', title: 'Airport' });
  sync.push(collections.document);
  await vi.advanceTimersByTimeAsync(2100);
  expect(setSealedData).toHaveBeenCalledOnce();
  const saved = collections.entries();
  stop();
  useOrganizer(null);
  localStorage.clear();
  useOrganizer(owner);
  expect(collections.entries()).toEqual([]);
  const stop2 = new AccountSync().start(core, [collections.document]);
  await vi.advanceTimersByTimeAsync(2100);
  expect(collections.entries()).toEqual(saved);
  expect(setSealedData).toHaveBeenCalledOnce();
  stop2();
});
test('Saturday night continues into Sunday and stops on the exact boundary', () => {
  const date = (day: number, h: number) => new Date(2025, 2, day, h);
  expect(isScheduled(profile, date(1, 21))).toBe(false);
  expect(isScheduled(profile, date(1, 22))).toBe(true);
  expect(isScheduled(profile, date(2, 6))).toBe(true);
  expect(isScheduled(profile, date(2, 7))).toBe(false);
  expect(isScheduled({ ...profile, from: '12:00', until: '12:00' }, date(2, 11))).toBe(true);
});
test('resolves space, network, per-chat and repeat-call exceptions', () => {
  useOrganizer(owner);
  agenda.put('night', { ...profile, muted: ['!space'], allowed: ['!vip'], networks: ['Signal'] });
  const rooms = [room, '!vip', '!signal', '!other'].map((room_id) => ({
    room_id,
    group_members: [],
    direct_targets: room_id === '!signal' ? ['@signal_42:test'] : [],
  })) as unknown as RoomListItemView[];
  quietState.rules = rulesFor(rooms, (id) => ([room, '!vip'].includes(id) ? ['!space'] : []));
  quietState.override = { id: 'night', until: 999999 };
  const r = activeRule(quietState.rules, quietState.override, 100);
  expect(blocked(r, room)).toBe(true);
  expect(blocked(r, room, false, true)).toBe(false);
  expect(blocked(r, '!vip')).toBe(false);
  expect(blocked(r, '!other')).toBe(false);
  expect(blocked(r, '!signal')).toBe(true);
  expect(silenceCall(room, 'a', 'e1', 100)).toBe(true);
  expect(silenceCall(room, 'a', 'e1', 120)).toBe(true);
  expect(silenceCall(room, 'a', 'e2', 130)).toBe(false);
  expect(silenceCall(room, 'a', 'e3', 181000)).toBe(true);
});
test('guard is opt-in and only warns on a recent private-to-group transition', () => {
  expect(hints(guards(), 'Anbei Teststraße 5', 0, true)).toEqual([]);
  const enabled = { ...guards(), group: true, attachment: true, address: true };
  enteredRoom(owner, '!direct', true, 1);
  enteredRoom(owner, room, false, 100);
  expect(justSwitched(owner, room, 101)).toBe(true);
  expect(justSwitched(owner, room, 121000)).toBe(false);
  expect(hints(enabled, 'Anbei Teststraße 5', 0, true)).toEqual([
    'transition',
    'missing',
    'addressFound',
  ]);
  expect(hints(enabled, 'Ohne Anhang', 0, false)).toEqual([]);
  expect(hints(enabled, 'Attached', 1, false)).toEqual([]);
  acknowledgeRoom(owner, room);
  expect(justSwitched(owner, room, 101)).toBe(false);
});
test('an unrelated question in a group is excluded and answering clears an older direct question', () => {
  const list = [
    hit('1', 'Bist du da?', false, 1),
    hit('2', 'Ich bringe die Tickets', true, 2),
    hit('3', 'Can you pick me up?', false, 3),
  ];
  expect(detectTasks(list, owner, new Set(), new Set()).map((t) => t.lane)).toEqual(['promise']);
  expect(detectTasks(list, owner, new Set([room]), new Set()).map((t) => t.event)).toEqual([
    '3',
    '2',
  ]);
  expect(detectTasks(list, owner, new Set(), new Set(['3'])).map((t) => t.event)).toEqual([
    '3',
    '2',
  ]);
});
test('Wrapped limits media to selected indexed events and counts repeated pages once', async () => {
  const time = new Date(2025, 3, 7, 18).getTime();
  const hits = [
    hit('$a', 'Hi 🌙', false, time),
    hit('$b', 'Cool 🌙', true, time + 10),
    hit('$c', 'one year ago', true, new Date(2024, 3, 7).getTime()),
  ];
  const rpc = { search: { messages: vi.fn(() => Promise.resolve({ hits })) } } as unknown as Rpc;
  observeMedia(owner, [room], room, [
    { event_id: '$a', content: { kind: 'audio', voice: true, duration_ms: 3000 } },
    { event_id: '$b', content: { kind: 'image' }, reactions: [{ senders: ['j', 'k'] }] },
  ] as TimelineItemView[]);
  const report = await wrapped(
    rpc,
    owner,
    [room],
    2025,
    4,
    (id) => id,
    () => true,
    () => {}
  );
  expect(report.sent).toBe(1);
  expect(report.received).toBe(1);
  expect(report.seconds).toBe(3);
  expect(report.photo?.count).toBe(2);
  expect(best(report.emoji, 1)).toEqual([['🌙', 2]]);
});
test('only accepts a limited visual palette from shared codes', () => {
  const style = {
    color: '#112233',
    shape: 'leaf',
    backdrop: 'dots',
    animate: false,
    chime: 'default',
  };
  expect(readStyle(JSON.stringify({ ...style, dangerous: 'bad' }))).toEqual(style);
  expect(readStyle(JSON.stringify({ ...style, color: 'url(https://invalid/)' }))).toBeNull();
  expect(styles.document.sealed).toBe(true);
});

test('a concurrent save cannot restore a deleted private folder or the text in it', () => {
  useOrganizer(owner);
  collections.put('box', { type: 'folder', created: 1, name: 'Trip' });
  const copy = structuredClone(collections.document.snapshot().content) as { rows: unknown[] };
  collections.put('box', null);
  copy.rows.push({
    id: 'c',
    revision: 1,
    value: {
      type: 'clip',
      folder: 'box',
      room,
      event: '$new',
      text: 'Secret ticket',
      at: 10,
      author: 'A',
      files: [],
    },
  });
  expect(collections.document.adopt(copy)).toBe(true);
  expect(collections.entries()).toEqual([]);
  expect(JSON.stringify(collections.document.snapshot())).not.toContain('Secret ticket');
});

test('storage exhaustion is visible and a later successful write recovers the full state', () => {
  useOrganizer(owner);
  vi.stubGlobal('localStorage', {
    setItem() {
      throw new DOMException('Full', 'QuotaExceededError');
    },
  });
  try {
    collections.put('one', { type: 'folder', created: 1, name: 'First' });
    expect(collections.storageError).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
  collections.put('two', { type: 'folder', created: 2, name: 'Second' });
  expect(collections.storageError).toBe(false);
  useOrganizer(null);
  useOrganizer(owner);
  expect(collections.entries()).toHaveLength(2);
});
