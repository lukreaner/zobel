import { expect, test, vi } from 'vitest';
import type { Rpc } from '#src/generated/protocol';
import { agenda, buildEvent, readEntries, type Occurrence } from '#lib/calendar/calendar-events.js';
import { startOfDay } from '#lib/day.js';
import { changeFor, newEventStart, writeCalendarChange } from './calendar.js';

const first = '2026-03-22T09:00:00';
const selected = '2026-04-05T09:00:00';
const before = { '2026-03-29T09:00:00': { excluded: true } };
const after = { '2026-04-12T09:00:00': { excluded: true } };
const series = {
  uid: 'series',
  title: 'Training',
  start: first,
  timeZone: 'Europe/Berlin',
  duration: 'PT1H',
  recurrenceRules: [{ frequency: 'weekly', count: 5, byDay: [{ day: 'su' }] }],
  recurrenceOverrides: { ...before, ...after },
};
function entry(event: unknown, event_id = '$old') {
  return { event, event_id, sender: '@a:x', timestamp: 0 };
}
function expand(event: unknown) {
  return agenda(readEntries([entry(event)]), Date.UTC(2026, 2, 1), Date.UTC(2026, 4, 1));
}
function draft({ item, start, end }: Occurrence) {
  return {
    title: 'Changed',
    description: '',
    location: '',
    start,
    end,
    allDay: item.all_day,
    frequency: item.recurrence?.frequency ?? null,
    until: null,
  };
}
function mockRpc() {
  return {
    calendar: {
      saveEvent: vi.fn<Rpc['calendar']['saveEvent']>().mockResolvedValue(null),
      subscribe: vi.fn<Rpc['calendar']['subscribe']>(),
    },
    timeline: { unsubscribe: vi.fn().mockResolvedValue(null) },
    messages: { redact: vi.fn<Rpc['messages']['redact']>().mockResolvedValue(null) },
  };
}

test('the chosen day defaults to nine, today to the next hour up to 23, agenda still rolls over', () => {
  const day = new Date(2026, 11, 31).getTime();
  const late = new Date(2026, 11, 31, 23, 50).getTime();
  expect(newEventStart(day, new Date(2026, 11, 30).getTime())).toBe(
    new Date(2026, 11, 31, 9).getTime()
  );
  expect(newEventStart(day, new Date(2026, 11, 31, 12, 15).getTime())).toBe(
    new Date(2026, 11, 31, 13).getTime()
  );
  expect(newEventStart(day, late)).toBe(new Date(2026, 11, 31, 23).getTime());
  expect(newEventStart(null, late)).toBe(startOfDay(day, 1));
});

test('editing one occurrence detaches its actual wall date before excluding it', async () => {
  const rpc = mockRpc();
  const occurrences = expand(series);
  expect(occurrences.map((o) => o.start)).toEqual([
    Date.UTC(2026, 2, 22, 8),
    Date.UTC(2026, 3, 5, 7),
    Date.UTC(2026, 3, 19, 7),
  ]);
  const occurrence = occurrences[1];
  const change = changeFor(occurrence, 'one');
  expect(change.item.start).toBe(selected);
  expect(change.item.recurrence).toBeNull();
  await writeCalendarChange(rpc, 'room', change, { ...draft(occurrence), frequency: null });
  const [[created], [edited]] = rpc.calendar.saveEvent.mock.calls;
  expect(created.replaces).toBeNull();
  expect(created.event).toMatchObject({
    uid: expect.not.stringMatching(/^series$/),
    start: selected,
    timeZone: 'Europe/Berlin',
    title: 'Changed',
  });
  expect(created.event).not.toHaveProperty('recurrenceRules');
  expect(created.event).not.toHaveProperty('recurrenceOverrides');
  expect(edited.replaces).toBe('$old');
  const exceptions = { ...before, ...after, [selected]: { excluded: true } };
  expect(edited.event).toMatchObject({ uid: 'series', recurrenceOverrides: exceptions });
  const rest = expand(edited.event);
  expect(rest.map((o) => o.recurrenceId)).toEqual([first, '2026-04-19T09:00:00']);
  // Exercise the real WASM builder as well as an edit through the save path.
  const all = changeFor(rest[0], 'all');
  expect(buildEvent(draft(rest[0]), all.item.raw, 'series', 0, 'UTC').recurrenceOverrides).toEqual(
    exceptions
  );
  await writeCalendarChange(rpc, 'room', all, draft(rest[0]));
  expect(rpc.calendar.saveEvent.mock.calls[2][0].event).toMatchObject({
    uid: 'series',
    recurrenceOverrides: exceptions,
  });
});

test('splits the rule and count including excluded slots on both sides of DST', async () => {
  const rpc = mockRpc();
  const [start, occurrence] = expand(series);
  expect(changeFor(start, 'following').scope).toBe('all');
  const change = changeFor(occurrence, 'following');
  await writeCalendarChange(rpc, 'room', change, draft(occurrence));
  const [[later], [earlier]] = rpc.calendar.saveEvent.mock.calls;
  expect(later.event).toMatchObject({
    start: selected,
    uid: expect.not.stringMatching(/^series$/),
    recurrenceRules: [{ frequency: 'weekly', count: 3, byDay: [{ day: 'su' }] }],
  });
  expect(earlier.event).toMatchObject({
    start: first,
    uid: 'series',
    recurrenceRules: [{ until: '2026-04-04T23:59:59' }],
  });
  expect(earlier.event).not.toHaveProperty('recurrenceRules.0.count');
  expect(change.remaining?.recurrenceOverrides).toEqual(before);
  expect(change.item.raw.recurrenceOverrides).toEqual(after);
  expect([...expand(earlier.event), ...expand(later.event)].map((o) => o.start)).toEqual(
    expand(series).map((o) => o.start)
  );
});

test.each(['one', 'following'] as const)(
  'delete %s writes only the amended series',
  async (scope) => {
    const rpc = mockRpc();
    const occurrence = expand(series)[1];
    await writeCalendarChange(rpc, 'room', changeFor(occurrence, scope), null);
    expect(rpc.messages.redact).not.toHaveBeenCalled();
    expect(rpc.calendar.saveEvent).toHaveBeenCalledOnce();
    expect(expand(rpc.calendar.saveEvent.mock.calls[0][0].event)).toHaveLength(
      scope === 'one' ? 2 : 1
    );
  }
);

test('an unmodelled rule allows only whole-series changes', async () => {
  const rpc = mockRpc();
  const occurrence = expand({
    ...series,
    recurrenceRules: [{ frequency: 'weekly', byHour: [9] }],
  })[0];
  expect(occurrence.item.recurrence?.modelled).toBe(false);
  const change = changeFor(occurrence, 'one');
  expect(change.scope).toBe('all');
  await writeCalendarChange(rpc, 'room', change, null);
  expect(rpc.messages.redact).toHaveBeenCalledWith(expect.objectContaining({ event_id: '$old' }));
});

test('all-day dates stay floating across a clock change', async () => {
  const rpc = mockRpc();
  const occurrence = expand({
    ...series,
    start: '2026-03-22T00:00:00',
    timeZone: null,
    showWithoutTime: true,
    duration: 'P2D',
  })[1];
  expect(occurrence.end).toBe(new Date(2026, 2, 31).getTime());
  await writeCalendarChange(rpc, 'room', changeFor(occurrence, 'one'), {
    ...draft(occurrence),
    frequency: null,
  });
  expect(rpc.calendar.saveEvent.mock.calls[0][0].event).toMatchObject({
    start: '2026-03-29T00:00:00',
    duration: 'P2D',
    timeZone: null,
  });
});

test.each([1, 2])('failure at write %i keeps the original and undoes new posts', async (step) => {
  const rpc = mockRpc();
  const occurrence = expand(series)[1];
  const entries = [entry(series)];
  const failure = new Error('offline');
  rpc.calendar.saveEvent.mockImplementation(({ event }) => {
    entries.push(entry(event, '$' + String(entries.length)));
    return entries.length === step + 1 ? Promise.reject(failure) : Promise.resolve(null);
  });
  rpc.calendar.subscribe.mockResolvedValue({ subscription: 1, failed: false, calendar: { entries, rsvps: [] } });
  await expect(
    writeCalendarChange(rpc, 'room', changeFor(occurrence, 'following'), draft(occurrence))
  ).rejects.toBe(failure);
  expect(rpc.calendar.saveEvent).toHaveBeenCalledTimes(step);
  expect(rpc.messages.redact.mock.calls.map(([call]) => call.event_id)).toEqual(
    step === 1 ? ['$1'] : ['$1', '$2']
  );
});

test('moving future starts also moves the keys of later exclusions', async () => {
  const occurrence = expand(series)[1];
  const rpc = mockRpc();
  await writeCalendarChange(rpc, 'room', changeFor(occurrence, 'following'), {
    ...draft(occurrence),
    start: occurrence.start + 3600000,
    end: occurrence.end + 3600000,
  });
  const [[later]] = rpc.calendar.saveEvent.mock.calls;
  expect(expand(later.event).map((o) => o.recurrenceId)).toEqual([
    '2026-04-05T10:00:00',
    '2026-04-19T10:00:00',
  ]);
});

test('a lost acknowledgement after replacement must not undo the only surviving copy', async () => {
  const rpc = mockRpc();
  const occurrence = expand(series)[1];
  rpc.calendar.saveEvent.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('timeout'));
  rpc.calendar.subscribe.mockImplementation(() =>
    Promise.resolve({ subscription: 1, failed: false, calendar: {
      entries: rpc.calendar.saveEvent.mock.calls.map(([{ event }], i) =>
        entry(event, '$new' + String(i))
      ),
      rsvps: [],
    }})
  );
  await expect(
    writeCalendarChange(rpc, 'room', changeFor(occurrence, 'following'), draft(occurrence))
  ).rejects.toThrow('timeout');
  expect(rpc.messages.redact).not.toHaveBeenCalled();
});
