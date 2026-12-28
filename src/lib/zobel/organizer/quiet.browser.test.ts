import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import { publishWebQuiet, quietPush, type Rule } from '#lib/notifications/quiet.js';
import { useOrganizer, agenda } from './books.svelte.js';
import { profiles, quietState } from './quiet.svelte.js';
import QuietSettings from './QuietSettings.svelte';
import QuietBanner from './QuietBanner.svelte';

vi.mock('#lib/rooms/room-list.svelte.js', () => ({
  useRoomList: () => ({
    rooms: Array.from({ length: 60 }, (_, i) => ({
      room_id: '!r' + i,
      display_name: i === 0 ? 'Q'.repeat(100) : 'Chat ' + i,
      room_kind: 'text',
      state: 'joined',
      group_members: [],
      direct_targets: [],
    })),
  }),
}));

const owner = '@quiet:test';
const profile: Rule = {
  id: 'sleep',
  allowed: ['!vip'],
  blocked: [],
  targeted: false,
  profile: {
    from: '22:30',
    until: '09:00',
    days: [5],
    scheduled: false,
    calls: false,
    repeat: true,
    direct: false,
    mentions: true,
  },
};
const force = { id: 'sleep', until: Date.now() + 60000 };

afterEach(async () => {
  useOrganizer(null);
  quietState.rules = [];
  quietState.override = null;
  await publishWebQuiet(owner, [], null);
  await publishWebQuiet(owner, [], null, 'serverA');
  localStorage.clear();
  await page.viewport(414, 800);
});

test('quiet hours survive closing IndexedDB and repeat calls are scoped to one owner and server', async () => {
  await publishWebQuiet(owner, [profile], force, 'serverA');
  expect(await quietPush(owner, '!work', false, false)).toBe(false);
  expect(await quietPush(owner, '!work', false, false, undefined, null, 'serverB')).toBe(false);
  expect(await quietPush(owner, '!work', false, false, undefined, null, 'serverA')).toBe(true);
  expect(await quietPush(owner, '!vip', false, false, undefined, null, 'serverA')).toBe(false);
  expect(await quietPush(owner, '!work', false, true, undefined, null, 'serverA')).toBe(false);
  const call = (sender: string, event: string) =>
    quietPush(owner, '!work', true, true, sender, event, 'serverA');
  expect(await call('@a:test', '1')).toBe(true);
  expect(await call('@a:test', '1')).toBe(true);
  expect(await call('@b:test', '2')).toBe(true);
  expect(await call('@a:test', '3')).toBe(false);
  expect(await call('@a:test', '1')).toBe(true);
  await publishWebQuiet(owner, [], null, 'serverA');
  expect(await call('@a:test', '4')).toBe(false);
  await publishWebQuiet(owner, [profile], force, 'serverA');
  expect(await call('@a:test', '5')).toBe(true);
});

test('a narrow settings panel keeps long names, time controls and paused schedules on screen', async () => {
  useOrganizer(owner);
  await page.viewport(280, 640);
  const screen = await render(QuietSettings);
  const fits = () => {
    const panel = document.querySelector<HTMLElement>('#zobel-quiet');
    if (!panel) throw new Error('Quiet settings missing');
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
    expect(panel.clientWidth).toBeLessThanOrEqual(280);
  };
  fits();
  await userEvent.click(screen.getByRole('button', { name: 'Sleep' }));
  await expect.element(screen.getByRole('textbox', { name: 'Profile name' })).toBeVisible();
  expect(document.querySelectorAll('.limit select')).toHaveLength(40);
  fits();
  await userEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  expect(profiles()).toHaveLength(1);
  const [entry] = profiles();
  agenda.put(entry.id, { ...entry.profile, name: 'X'.repeat(50) });
  await tick();
  fits();
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Allow calls', exact: true }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(profiles()[0].profile.calls).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  useOrganizer('@alt:test');
  await tick();
  expect(document.querySelector('form')).toBeNull();
  expect(profiles()).toHaveLength(0);
});

test('the sidebar can pause a long-named profile in a narrow pane', async () => {
  useOrganizer(owner);
  await page.viewport(240, 640);
  quietState.rules = [
    {
      ...profile,
      profile: {
        ...profile.profile,
        type: 'quiet',
        name: 'Z'.repeat(50),
        networks: [],
        allowed: [],
        muted: [],
        hide: false,
      },
    },
  ];
  quietState.override = force;
  const screen = await render(QuietBanner);
  const button = screen.getByRole('button', { name: /Pause for 1 hour/ });
  await expect.element(button).toBeVisible();
  expect(button.element().scrollWidth).toBeLessThanOrEqual(240);
  await userEvent.click(button);
  expect(agenda.get('focus')).toMatchObject({ type: 'focus', id: '' });
});
