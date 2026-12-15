import { expect, test, vi } from 'vitest';
import type { RoomListItemView, Rpc, SearchHitView } from '#src/generated/protocol';
import {
  anniversaries,
  calendarDay,
  collect,
  contacts,
  dateKey,
  dayRange,
  parseChoices,
} from './album';

const owner = '@me:test';
const friend = '@lina:test';
const other = '@other:test';
const room = {
  room_id: '!sun:test',
  display_name: 'Lina',
  is_direct: true,
  state: 'joined',
  room_kind: 'text',
  group_members: [],
  direct_targets: [friend],
} as unknown as RoomListItemView;
const people = contacts([room], owner, []);
const today = new Date(2026, 6, 6, 12);
const day = new Date(2025, 6, 6, 12);
const hit = {
  room_id: room.room_id,
  sender: friend,
  origin_server_ts: day.getTime(),
  event_id: '$hello',
  body: 'The lighthouse is still there!',
} as SearchHitView;
const date = { mode: 'date', day } as const;

const request = { owner, people, hidden: [], excluded: [], trip: date, today, active: () => true };

function setup(hits: SearchHitView[]) {
  const messages = vi.fn<Rpc['search']['messages']>().mockResolvedValue({ hits });
  return { rpc: { search: { messages } } as unknown as Rpc, messages };
}

test('calendar bounds respect leap days, short months and local midnight', () => {
  expect(anniversaries(new Date(2024, 1, 29)).map(dateKey)).toEqual([
    '2024-01-29',
    '2020-02-29',
    '2016-02-29',
  ]);
  expect(dateKey(anniversaries(new Date(2025, 2, 31))[0])).toBe('2025-02-28');
  expect(calendarDay('2025-02-29')).toBeUndefined();
  expect(calendarDay('')).toBeUndefined();
  expect(dayRange(new Date(2026, 2, 29, 12))).toEqual({
    after_ts: new Date(2026, 2, 29).getTime(),
    before_ts: new Date(2026, 2, 30).getTime() - 1,
  });
});

test('one opt-in covers multiple DMs but never groups, ambiguous rooms or ignored people', () => {
  const more = { ...room, room_id: '!second:test' };
  expect(
    contacts(
      [
        room,
        more,
        { ...room, is_direct: false },
        { ...room, state: 'left' },
        { ...room, is_tombstoned: true },
        { ...room, direct_targets: [other] },
        { ...room, direct_targets: [friend, other] },
        { ...room, group_members: [{ user_id: other, name: null, avatar_url: null }] },
      ],
      owner,
      [other]
    )
  ).toEqual([{ id: friend, name: 'Lina', rooms: [room.room_id, more.room_id] }]);
  expect(
    parseChoices({ people: [friend, friend, 123, null, ''], hidden: ['$abc', false] })
  ).toEqual({ people: [friend], hidden: ['$abc'] });
  expect(parseChoices(null)).toEqual({ people: [], hidden: [] });
});

test('no search with an empty selection or future date', async () => {
  const { rpc, messages } = setup([hit]);
  await collect(rpc, { ...request, people: [] });
  await collect(rpc, { ...request, trip: { mode: 'date', day: today } });
  expect(messages).not.toHaveBeenCalled();
});

test('apply sender, room and time restrictions again before showing results', async () => {
  const { rpc, messages } = setup([
    hit,
    hit,
    { ...hit, event_id: '$foreign', sender: other },
    { ...hit, event_id: '$mine', sender: owner, room_id: '!not-selected:test' },
    { ...hit, event_id: '$late', origin_server_ts: today.getTime() },
    { ...hit, event_id: '$hidden' },
    { ...hit, event_id: '$quote', body: '> @other:test says hi' },
    { ...hit, event_id: '$mention', body: 'See @other:test' },
    { ...hit, event_id: '$code', body: 'Your code is 842349' },
  ]);
  const result = await collect(rpc, { ...request, hidden: ['$hidden'], excluded: [other] });
  expect(result).toEqual([{ day, moments: [{ ...hit, person: friend }] }]);
  expect(messages).toHaveBeenCalledWith(
    expect.objectContaining({
      query: '',
      context: 0,
      order: 'oldest',
      filter: expect.objectContaining({
        rooms: [room.room_id],
        senders: [owner, friend],
        not_mentions: [other],
        ...dayRange(day),
      }),
    })
  );
});

test('shuffle chooses an occupied day without loading the entire history', async () => {
  const { rpc, messages } = setup([hit]);
  const result = await collect(rpc, { ...request, trip: { mode: 'shuffle' } });
  expect(result[0].moments[0].event_id).toBe(hit.event_id);
  expect(messages.mock.calls.length).toBeLessThanOrEqual(4);
});

test('switching accounts mid-read drops pending results and stops anniversary lookups', async () => {
  const { rpc, messages } = setup([hit]);
  let active = true;
  const pending = collect(rpc, { ...request, trip: { mode: 'anniversary' }, active: () => active });
  active = false;
  expect(await pending).toEqual([]);
  expect(messages).toHaveBeenCalledTimes(1);
});
