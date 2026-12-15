import { expect, test, vi, afterEach } from 'vitest';
import { page, commands } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { RoomListItemView, Rpc, SearchHitView } from '#src/generated/protocol';
import { setLanguage } from '#lib/i18n.js';
import { anniversaries } from './memories/album';
import TimeTravel from './memories/TimeTravel.svelte';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateColorScheme: (scheme: 'light' | 'dark') => Promise<void>;
  }
}

const owner = '@me:test';
const key = 'zobel-time-travel-v1.' + owner;
const room = {
  room_id: '!sun:test',
  display_name: 'Lina',
  canonical_alias: null,
  is_direct: true,
  state: 'joined',
  room_kind: 'text',
  group_members: [],
  direct_targets: ['@lina:test'],
} as unknown as RoomListItemView;
const rooms = [
  room,
  { ...room, room_id: '!moon:test', display_name: 'Nina', direct_targets: ['@nina:test'] },
];
const today = new Date();
const dates = anniversaries(today);
function excerpt(n: number, body: string) {
  const date = dates[n];
  date.setHours(18, 35);
  return {
    room_id: room.room_id,
    event_id: '$' + String(n),
    body,
    sender: room.direct_targets[0],
    origin_server_ts: date.getTime(),
  } as SearchHitView;
}

afterEach(async () => {
  localStorage.removeItem(key);
  await setLanguage('en');
  await commands.emulateColorScheme('light');
});

test('from consent to the original message, hiding a moment and removing the person', async () => {
  await setLanguage('de');
  await page.viewport(390, 844);
  const hits = [
    excerpt(
      1,
      'Weißt du noch, wie wir die ganze Nacht am See saßen und Sternschnuppen gezählt haben?'
    ),
    excerpt(2, 'Der erste Schnee! Lass uns morgen früh rausgehen. ❄️'),
  ];
  const messages = vi.fn().mockResolvedValue({ hits });
  const rpc = {
    account: { ignoredUsers: async () => ['@nina:test'] },
    search: { messages },
  } as unknown as Rpc;
  const { container } = await render(TimeTravel, { owner, rpc, active: () => owner, rooms });
  const search = page.getByRole('searchbox');
  await expect.element(search).toBeVisible();
  expect(container.textContent).not.toContain('Lina');
  expect(messages).not.toHaveBeenCalled();
  await search.fill('ina');
  expect(container.textContent).not.toContain('Nina');
  await page.getByRole('button', { name: /Lina/ }).click();
  expect(messages).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Zeitreise starten' }).click();
  await expect.element(page.getByText(hits[0].body)).toBeVisible();
  const link = container.querySelector('article a');
  expect(link?.getAttribute('href')).toContain('event=%241');
  expect(container.scrollWidth).toBeLessThanOrEqual(390);
  await page.viewport(960, 1000);
  await commands.emulateColorScheme('dark');
  await page.getByRole('button', { name: 'Ausblenden' }).first().click();
  expect(container.textContent).not.toContain(hits[0].body);
  await page.getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('button', { name: 'Zeitreise starten' }).click();
  await expect.element(page.getByText(hits[1].body)).toBeVisible();
  expect(container.textContent).not.toContain(hits[0].body);
  await page.getByRole('button', { name: /Personen/ }).click();
  await page.getByRole('button', { name: /Lina aus/ }).click();
  expect(container.textContent).not.toContain('Lina');
  expect(localStorage.getItem(key)).not.toContain('@lina');
  expect(localStorage.getItem(key)).not.toContain('Schnee');
});

test('a failed ignore list lookup keeps the album closed even with a stored selection', async () => {
  localStorage.setItem(key, JSON.stringify({ people: ['@lina:test'], hidden: [] }));
  const messages = vi.fn();
  const rpc = {
    account: { ignoredUsers: vi.fn().mockRejectedValue(new Error('offline')) },
    search: { messages },
  } as unknown as Rpc;
  const { container } = await render(TimeTravel, { owner, rpc, active: () => owner, rooms });
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(messages).not.toHaveBeenCalled();
  expect(container.textContent).not.toContain('Lina');
});

test('removing a person while a search runs cancels the rest of the trip', async () => {
  localStorage.setItem(key, JSON.stringify({ people: ['@lina:test'], hidden: [] }));
  const pending = Promise.withResolvers<{ hits: SearchHitView[] }>();
  const messages = vi.fn(() => pending.promise);
  const rpc = { account: { ignoredUsers: async () => [] }, search: { messages } } as unknown as Rpc;
  const { container } = await render(TimeTravel, { owner, rpc, active: () => owner, rooms });
  await page.getByRole('button', { name: 'Start time travel' }).click();
  await expect.poll(() => messages.mock.calls.length).toBe(1);
  await page.getByRole('button', { name: /People/ }).click();
  await page.getByRole('button', { name: /Remove Lina/ }).click();
  pending.resolve({ hits: [excerpt(0, 'hidden text')] });
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(container.textContent).not.toContain('hidden text');
  expect(messages).toHaveBeenCalledTimes(1);
  expect(container.querySelector('article')).toBeNull();
});
