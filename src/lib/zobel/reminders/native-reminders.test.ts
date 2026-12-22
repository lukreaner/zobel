// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('#lib/platform/os.js', () => ({ isAndroid: () => true }));
import { invoke } from '@tauri-apps/api/core';

import { notificationNumber, planNatively } from './native-reminders.js';
import type { Reminder } from './reminders.svelte.js';

const text = { channel: 'Reminders', title: () => 'Reminder', body: (r: Reminder) => r.text };
const entry = (id: string, at: number): Reminder => ({
  id,
  roomId: '!a',
  eventId: id,
  text: 'Hallo',
  name: 'Lena',
  at,
  created: 1,
});
let waiting: number[] = [];

beforeEach(() => {
  localStorage.clear();
  waiting = [];
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation((command, args) => {
    if (command.endsWith('get_pending')) return Promise.resolve(waiting.map((id) => ({ id })));
    if (command.endsWith('notify')) {
      waiting.push((args as { options: { id: number } }).options.id);
    }
    return Promise.resolve(null);
  });
});

const calls = (name: string) =>
  vi.mocked(invoke).mock.calls.filter(([command]) => command === `plugin:notifications|${name}`);

test('a reminder is planned once, with what a tap needs to open its message', async () => {
  await planNatively([entry('$one', 1_800_000_000_000)], '@me', text);
  await planNatively([entry('$one', 1_800_000_000_000)], '@me', text);
  expect(calls('notify')).toHaveLength(1);
  expect(calls('notify')[0][1]).toMatchObject({
    options: {
      id: notificationNumber('@me $one'),
      schedule: { at: { date: '2027-01-15T08:00:00.000Z', allowWhileIdle: true } },
      extra: { user_id: '@me', room_id: '!a', event_id: '$one' },
    },
  });
});

test('moved, it is planned anew; dropped, it is cancelled; raised, it stays on the screen', async () => {
  await planNatively([entry('$one', 2000), entry('$two', 2000)], '@me', text);
  await planNatively([entry('$one', 3000), entry('$two', 2000)], '@me', text);
  expect(calls('cancel').map(([, args]) => args)).toEqual([
    { notifications: [notificationNumber('@me $one')] },
  ]);
  expect(calls('notify')).toHaveLength(3);
  waiting = [];
  await planNatively([], '@me', text);
  expect(calls('cancel')).toHaveLength(1);
});

test('another account keeps its own', async () => {
  await planNatively([entry('$one', 2000)], '@me', text);
  await planNatively([], '@other', text);
  expect(calls('cancel')).toHaveLength(0);
});
