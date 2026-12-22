// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

import {
  chatReminderId,
  comingReminders,
  dropReminder,
  dueReminders,
  isSnoozed,
  remindersDocument,
  runReminders,
  setReminder,
  useReminderAccount,
  type Reminder,
  type ReminderHost,
} from './reminders.svelte.js';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

function message(id: string, at: number, text = 'Hallo'): Omit<Reminder, 'created'> {
  return { id, roomId: '!a', eventId: id, text, name: 'Lena', at };
}

function room(latest: number): RoomListItemView {
  return { room_id: '!a', latest_event: { timestamp: latest } } as unknown as RoomListItemView;
}

function host(own = false, timestamp: number | null = null) {
  return {
    raise: vi.fn<ReminderHost['raise']>(),
    latest: () => ({ own, timestamp }),
  } satisfies ReminderHost;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  localStorage.clear();
  useReminderAccount(null);
  useReminderAccount('@me:example.org');
});

afterEach(() => {
  vi.useRealTimers();
});

test('a reminder becomes due at its time, is raised once and stays until ticked off', () => {
  setReminder(message('$one', NOW + HOUR));
  expect(dueReminders()).toEqual([]);
  expect(comingReminders(() => true)).toHaveLength(1);

  const first = host();
  runReminders(first);
  vi.advanceTimersByTime(HOUR + 10);
  expect(dueReminders().map((entry) => entry.id)).toEqual(['$one']);
  runReminders(first);
  runReminders(first);
  expect(first.raise).toHaveBeenCalledTimes(1);

  // Neither after a restart.
  useReminderAccount(null);
  useReminderAccount('@me:example.org');
  runReminders(first);
  expect(first.raise).toHaveBeenCalledTimes(1);
  expect(dueReminders()).toHaveLength(1);
  dropReminder('$one');
  expect(dueReminders()).toEqual([]);
});

test('each account has reminders of its own', () => {
  setReminder(message('$one', NOW + HOUR));
  useReminderAccount('@other:example.org');
  expect(comingReminders(() => true)).toEqual([]);
  useReminderAccount('@me:example.org');
  expect(comingReminders(() => true)).toHaveLength(1);
});

test('a chat put off is away until its time or a new message, and done with once answered', () => {
  const id = chatReminderId('!a');
  setReminder({ ...message(id, NOW + HOUR), eventId: null });
  expect(isSnoozed(room(NOW - 1))).toBe(true);
  expect(isSnoozed(room(NOW + 1))).toBe(false);

  runReminders(host(false, NOW + 1));
  vi.advanceTimersByTime(HOUR + 10);
  expect(isSnoozed(room(NOW - 1))).toBe(false);
  expect(dueReminders()).toHaveLength(1);

  runReminders(host(true, NOW + 2));
  expect(dueReminders()).toEqual([]);
});

test('what is to come is handed to the system', () => {
  setReminder(message('$late', NOW + HOUR));
  setReminder(message('$gone', NOW - HOUR));
  const plan = vi.fn();
  runReminders({ ...host(), plan });
  expect(plan.mock.calls[0][0]).toMatchObject([{ id: '$late' }]);
  expect(plan.mock.calls[0][1]).toBe('@me:example.org');
});

test('a long text is cut, and its lines are joined', () => {
  setReminder(message('$one', NOW + HOUR, `a\n\nb ${'x'.repeat(400)}`));
  const [entry] = comingReminders(() => true);
  expect(entry.text.startsWith('a b x')).toBe(true);
  expect(entry.text).toHaveLength(200);
});

test('two devices: one set here, one ticked off there and one moved there all count', () => {
  const entry = (id: string, created: number, at = NOW + HOUR): Reminder => ({
    ...message(id, at),
    created,
  });
  const document = (...reminders: Reminder[]) => ({ v: 1, reminders });
  const both = [entry('$kept', 1), entry('$ticked', 1), entry('$moved', 1)];
  const merged = remindersDocument.merge?.(
    document(...both),
    document(...both, entry('$new', 2)),
    document(entry('$kept', 1), entry('$moved', 5, NOW + 2 * HOUR))
  ) as { reminders: Reminder[] };
  expect(merged.reminders.map(({ id, at }) => [id, at - NOW]).sort()).toEqual([
    ['$kept', HOUR],
    ['$moved', 2 * HOUR],
    ['$new', HOUR],
  ]);
});

test('the first sync keeps what only this device has; nonsense changes nothing', () => {
  setReminder(message('$here', NOW + HOUR));
  expect(remindersDocument.adopt({ v: 9 })).toBe(false);
  const there = { ...message('$there', NOW + HOUR), created: 1 };
  expect(remindersDocument.adopt({ v: 1, reminders: [there, { id: 4 }] }, true)).toBe(true);
  expect(
    comingReminders(() => true)
      .map((entry) => entry.id)
      .sort()
  ).toEqual(['$here', '$there']);
});
