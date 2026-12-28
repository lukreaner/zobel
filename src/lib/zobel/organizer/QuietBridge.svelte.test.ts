// @vitest-environment happy-dom
import { render } from '@testing-library/svelte';
import { flushed } from '#lib/ui/flushed.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { RoomList } from '#lib/rooms/room-list.svelte.js';
import { roomView } from '#lib/test-support/room-views.js';
import { agenda, useOrganizer, type Quiet } from './books.svelte.js';
import { active, activate, hiddenRoom, quietState } from './quiet.svelte.js';
import QuietBridge from './QuietBridge.svelte';

const publish = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('./android-quiet.js', () => ({ publishAndroidQuiet: publish }));
vi.mock('#lib/platform/os.js', async (original) => ({
  ...(await original<object>()),
  isAndroid: () => true,
}));
vi.mock('#lib/rooms/room-list.svelte.js', async (original) => ({
  ...(await original<object>()),
  useRoomList: () => rooms,
}));

let rooms: RoomList;
const owner = '@me:test';
const profile: Quiet = {
  type: 'quiet',
  name: 'Night',
  scheduled: true,
  days: [6],
  from: '22:00',
  until: '06:00',
  direct: false,
  mentions: false,
  calls: false,
  repeat: true,
  hide: true,
  allowed: [],
  muted: [],
  networks: [],
};
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.setSystemTime(new Date(2026, 11, 26, 21, 59));
  rooms = new RoomList({} as CoreClient);
  rooms.rooms = [roomView({ room_id: '!one' })];
  useOrganizer(owner);
  publish.mockClear();
});
afterEach(() => {
  useOrganizer(null);
  quietState.rules = [];
  quietState.override = null;
  localStorage.clear();
  vi.useRealTimers();
});

test('only scheduled boundaries and active overrides keep a timer alive', async () => {
  const view = render(QuietBridge);
  expect(vi.getTimerCount()).toBe(0);
  expect(publish).toHaveBeenCalledExactlyOnceWith(owner, [], null);
  agenda.put('night', profile);
  await flushed();
  expect(active()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(60000);
  expect(active()?.id).toBe('night');
  expect(hiddenRoom('!one')).toBe(true);
  activate('', 60);
  await flushed();
  expect(active()).toBeUndefined();
  await vi.advanceTimersByTimeAsync(3600000);
  expect(active()?.id).toBe('night');
  await vi.advanceTimersByTimeAsync(7 * 3600000);
  expect(active()).toBeUndefined();
  agenda.put('night', { ...profile, scheduled: false });
  await flushed();
  expect(vi.getTimerCount()).toBe(0);
  activate('night', 15);
  await flushed();
  expect(active()?.id).toBe('night');
  agenda.put('night', null);
  await flushed();
  expect(active()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
  expect(publish).toHaveBeenLastCalledWith(owner, [], null);
  view.unmount();
});

test('a stream of preview changes never starves the receiver or churns the stored policy', async () => {
  const space = vi.spyOn(rooms, 'roomSpaces');
  agenda.put('night', { ...profile, muted: ['!s'], networks: ['Signal'] });
  render(QuietBridge);
  expect(space).toHaveBeenCalledTimes(1);
  for (let n = 0; n < 25; n++) {
    rooms.rooms = [
      roomView({ room_id: '!one', unread: n }),
      roomView({ room_id: '!two', direct_targets: ['@signal_4:test'] }),
    ];
    await flushed();
    await vi.advanceTimersByTimeAsync(40);
  }
  expect(publish).toHaveBeenCalledTimes(2);
  expect(quietState.rules[0].blocked).toContain('!two');
  expect(space).toHaveBeenCalledTimes(3);
  activate('', 60);
  await flushed();
  expect(publish).toHaveBeenCalledTimes(3);
  expect(publish.mock.lastCall?.[2]).toMatchObject({ id: '' });
  rooms.rooms = [...rooms.rooms].reverse();
  await flushed();
  await vi.advanceTimersByTimeAsync(850);
  expect(publish).toHaveBeenCalledTimes(3);
  useOrganizer('@alt:test');
  await flushed();
  expect(publish).toHaveBeenLastCalledWith('@alt:test', [], null);
  expect(vi.getTimerCount()).toBe(0);
});

test('plain schedules ignore room updates and unrelated organizer writes', async () => {
  const space = vi.spyOn(rooms, 'roomSpaces');
  agenda.put('night', { ...profile, scheduled: false });
  render(QuietBridge);
  rooms.rooms = [roomView({ room_id: '!two' })];
  agenda.put('other', { type: 'dismissed', at: 10 });
  await flushed();
  expect(publish).toHaveBeenCalledTimes(1);
  expect(space).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
