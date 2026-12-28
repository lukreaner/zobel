import { expect, test } from 'vitest';

import type { TimelineItemView } from '#src/generated/protocol';

import { foreignOf, mergeHistories, type OtherHistory } from './merge';

const item = (id: string, timestamp: number, kind = 'message', event = true) =>
  ({
    id,
    event_id: event ? `$${id}` : null,
    transaction_id: null,
    thread_root: null,
    timestamp,
    content: { kind },
    reactions: [],
    read_by: ['@x'],
    read_timestamps: {},
  }) as unknown as TimelineItemView;

const other = (items: TimelineItemView[], complete = true): OtherHistory => ({
  roomId: '!b',
  items,
  complete,
});
const read = (items: readonly TimelineItemView[]) =>
  items.map((entry) => foreignOf(entry)?.item.id ?? entry.id).join(' ');

test('the others’ messages stand among the open chat’s, by time', () => {
  const own = [item('1', 10), item('2', 30), item('3', 50)];
  const merged = mergeHistories(own, true, [other([item('a', 5), item('b', 40), item('c', 60)])]);
  expect(read(merged)).toBe('a 1 2 b 3 c');
});

test('they have no event of their own here, which receipts and jumps go by', () => {
  const theirs = item('a', 5);
  const [row] = mergeHistories([item('1', 10)], true, [other([theirs])]);
  expect(row).toMatchObject({ event_id: null, id: '!b|a', read_by: [] });
  expect(foreignOf(row)).toEqual({ roomId: '!b', item: theirs });
  // The same row again, so that it is drawn once.
  expect(mergeHistories([item('1', 10)], true, [other([theirs])])[0]).toBe(row);
});

test('nothing is shown from before what is loaded of any of them', () => {
  const own = [item('1', 10), item('2', 30)];
  const theirs = [item('a', 5), item('b', 20)];
  expect(read(mergeHistories(own, false, [other(theirs)]))).toBe('1 b 2');
  const third: OtherHistory = { roomId: '!c', items: [item('x', 25)], complete: false };
  expect(read(mergeHistories(own, false, [other(theirs), third]))).toBe('1 x 2');
});

test('only messages come over, and what has no time keeps its place', () => {
  const own = [item('start', 0, 'timeline_start', false), item('1', 10)];
  const theirs = [item('join', 4, 'membership'), item('day', 4, 'date_divider'), item('a', 5)];
  expect(read(mergeHistories(own, true, [other(theirs)]))).toBe('start a 1');
});

test('duplicate folding is optional, local to the person and leaves replies and old messages intact', () => {
  const text = (id: string, time: number) =>
    ({
      ...item(id, time),
      content: { kind: 'message', body: 'Hello from the train' },
    }) as TimelineItemView;
  const own = [text('1', 100)];
  const otherRoom = other([
    text('a', 450),
    { ...text('b', 500), in_reply_to: {} } as TimelineItemView,
    text('c', 170_000),
  ]);
  expect(read(mergeHistories(own, true, [otherRoom]))).toBe('1 a b c');
  expect(read(mergeHistories(own, true, [{ ...otherRoom, foldDuplicates: true }]))).toBe('1 b c');
});

test('matching images fold only across chats and never hide own messages', () => {
  const picture = (id: string, source: string) =>
    ({
      ...item(id, 500),
      content: { kind: 'image', source, spoiler: null },
    }) as TimelineItemView;
  const own = [picture('1', 'a')];
  const secondary = {
    ...other([
      picture('a', 'a'),
      picture('b', 'b'),
      picture('c', 'b'),
      { ...picture('d', 'a'), is_own: true },
    ]),
    foldDuplicates: true,
  };
  expect(read(mergeHistories(own, true, [secondary]))).toBe('1 b c d');
});
