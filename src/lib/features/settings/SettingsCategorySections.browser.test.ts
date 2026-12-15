import { afterEach, onTestFinished, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('#lib/platform/overlay-back.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/platform/overlay-back.svelte.js')>()),
  holdOverlayBack: () => {},
}));
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import { settingsCategories } from '#lib/settings/registry.js';
import { applyDeploymentLocks, setPreference } from '#lib/settings/preferences.svelte.js';

import SettingsCategorySections from './SettingsCategorySections.svelte';

afterEach(async () => {
  await page.viewport(414, 800);
  setPreference('textScale', 1);
  setPreference('sidebarThreadLimit', 3);
  setPreference('emoticonToEmoji', false);
  localStorage.removeItem('sable-preferences');
});

function storedTextScale(): number | undefined {
  const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as {
    textScale?: number;
  };
  return stored.textScale;
}

test('the sidebar thread limit stores a count, including zero, without a percent sign', async () => {
  const category = settingsCategories.find((entry) => entry.id === 'sidebar');
  if (!category) throw new Error('the sidebar category is missing');
  const screen = await render(SettingsCategorySections, { category });
  const field = screen.getByRole('spinbutton', { name: 'Threads per room in the chat list' });
  await expect.element(field).toHaveValue(3);
  expect(field.element().closest('label')?.textContent).not.toContain('%');
  await userEvent.fill(field.element(), '0');
  await userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue(0);
  expect(JSON.parse(localStorage.getItem('sable-preferences') ?? '{}')).toMatchObject({
    sidebarThreadLimit: 0,
  });
  await userEvent.fill(field.element(), '35');
  await userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue(20);
});

test('a size setting takes a typed percentage and clamps it', async () => {
  const category = settingsCategories.find((entry) => entry.id === 'accessibility');
  if (!category) throw new Error('the accessibility category is missing');
  const screen = await render(SettingsCategorySections, { category });
  const field = screen.getByRole('spinbutton', { name: 'Text size in percent' });

  await userEvent.fill(field.element(), '120');
  await userEvent.keyboard('{Enter}');
  await expect.poll(storedTextScale).toBe(1.2);

  await userEvent.fill(field.element(), '900');
  await userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue(150);
  await expect.poll(storedTextScale).toBe(1.5);
});

test('the media preview setting is offered in privacy settings', async () => {
  const category = settingsCategories.find((entry) => entry.id === 'privacy');
  if (!category) throw new Error('the privacy category is missing');
  const screen = await render(SettingsCategorySections, { category });

  await expect.element(screen.getByRole('switch', { name: 'Avatars on invites' })).toBeChecked();
});

test('the emoticon conversion setting is off by default and persists its choice', async () => {
  const category = settingsCategories.find((entry) => entry.id === 'composer');
  if (!category) throw new Error('the composer category is missing');
  const screen = await render(SettingsCategorySections, { category });
  const toggle = screen.getByRole('switch', { name: 'Convert emoticons to emoji' });

  await expect.element(toggle).not.toBeChecked();
  await userEvent.click(toggle);
  await expect.element(toggle).toBeChecked();
  await expect
    .poll(() => {
      const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as {
        emoticonToEmoji?: boolean;
      };
      return stored.emoticonToEmoji;
    })
    .toBe(true);
});

test('mobile: a dropdown opens as a sheet of choices', async () => {
  await page.viewport(412, 915);
  const category = settingsCategories.find((entry) => entry.id === 'sidebar');
  if (!category) throw new Error('the sidebar category is missing');
  const screen = await render(SettingsCategorySections, { category });

  await userEvent.click(screen.getByRole('button', { name: 'Room icons' }));
  const sheet = screen.getByRole('dialog', { name: 'Room icons' });
  await userEvent.click(sheet.getByRole('radio', { name: 'Never' }));

  await expect.poll(() => screen.getByRole('dialog').elements().length).toBe(0);
  await expect
    .poll(() => screen.getByRole('button', { name: 'Room icons' }).element().textContent)
    .toContain('Never');
});

test('profile change propagation is disabled when the homeserver lacks MSC4466', async () => {
  const { core } = await import('#lib/core/__mocks__/context.js');
  vi.mocked(core.rpc.session.serverSupport).mockResolvedValueOnce({
    sliding_sync: true,
    delayed_events: true,
    sticky_events: true,
    profile_propagation: false,
    unredacted_events: true,
  });
  const category = settingsCategories.find((entry) => entry.id === 'account');
  if (!category) throw new Error('the account category is missing');
  const screen = await render(SettingsCategorySections, { category });

  await expect.element(screen.getByText('Not supported by your homeserver')).toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Apply name and avatar changes to' }))
    .toBeDisabled();
});

test('a setting locked by the deployment is disabled with a hint', async () => {
  const category = settingsCategories.find((entry) => entry.id === 'accessibility');
  if (!category) throw new Error('the accessibility category is missing');
  applyDeploymentLocks({ textScale: 1.2 });
  const screen = await render(SettingsCategorySections, { category });

  await expect
    .element(screen.getByRole('spinbutton', { name: 'Text size in percent' }))
    .toBeDisabled();
  await expect.element(screen.getByText('Managed by your organization').first()).toBeVisible();
});

test('a category with tabs shows one tab at a time and opens the tab of a focused row', async () => {
  const developer = settingsCategories.find((entry) => entry.id === 'developer');
  if (!developer) throw new Error('the developer category is missing');
  const items = developer.items.filter(
    (item) => item.key === 'developerTools' || item.key === 'showTranslationStrings'
  );
  const category = {
    ...developer,
    tabs: [
      { id: 'first', name: 'settings.developerTabOverview' },
      { id: 'second', name: 'settings.developerTabLogs' },
    ],
    sections: [
      { id: 'one', name: 'settings.developerStatusTitle' },
      { id: 'two', name: 'settings.developerLogsTitle', tab: 'second' },
    ],
    items: items.map((item) => ({
      ...item,
      gatedBy: undefined,
      section: item.key === 'developerTools' ? 'one' : 'two',
    })),
    targets: [],
  };
  const screen = await render(SettingsCategorySections, {
    category,
    focus: 'show-translation-strings',
  });

  await expect
    .element(screen.getByRole('tab', { name: 'Logs' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(screen.getByRole('switch', { name: /translation/i })).toBeVisible();
  expect(screen.getByRole('switch', { name: 'Enable developer tools' }).query()).toBeNull();

  await userEvent.click(screen.getByRole('tab', { name: 'Overview' }));
  await expect
    .element(screen.getByRole('switch', { name: 'Enable developer tools' }))
    .toBeVisible();
  expect(screen.getByRole('switch', { name: /translation/i }).query()).toBeNull();
});

test.each(['light', 'dark'])(
  'the %s glass settings group keeps controls clear without extra blur',
  async (theme) => {
    await page.viewport(390, 790);
    await import('#lib/zobel/glass-look.css');
    await import('#lib/zobel/liquid-glass.css');
    const root = document.documentElement;
    root.dataset.zobelGlass = 'all';
    root.classList.add(theme);
    onTestFinished(() => {
      delete root.dataset.zobelGlass;
      root.classList.remove(theme);
    });
    const category = settingsCategories.find((entry) => entry.id === 'sidebar');
    if (!category) throw new Error('the sidebar category is missing');
    const screen = await render(SettingsCategorySections, { category });
    screen.container.classList.add('settings-shell');
    const field = screen
      .getByRole('spinbutton', { name: 'Threads per room in the chat list' })
      .element();
    const group = field.closest('.settings-rows');
    if (!group) throw new Error('Missing group');
    const panel = getComputedStyle(group);
    expect(parseFloat(panel.borderRadius)).toBeGreaterThan(0);
    expect(panel.backdropFilter).toBe('none');
    expect(panel.boxShadow).not.toBe('none');
    expect(field.getBoundingClientRect().right).toBeLessThanOrEqual(
      group.getBoundingClientRect().right
    );
  }
);

test('choose a sync category and keep one local exception on a narrow screen', async () => {
  const { syncsPreference, setPreferenceSync } =
    await import('#lib/settings/preferences.svelte.js');
  const { syncGroups } = await import('#lib/settings/sync-groups.js');
  const appearance = syncGroups.find((group) => group.id === 'appearance');
  if (!appearance) throw new Error('the appearance group is missing');
  const keys = appearance.choices.map((item) => item.key);
  const synced = keys.filter(syncsPreference);
  const local = keys.filter((key) => !syncsPreference(key));
  onTestFinished(() => {
    setPreferenceSync(synced, true);
    setPreferenceSync(local, false);
  });
  await page.viewport(340, 800);
  const category = settingsCategories.find((entry) => entry.id === 'account');
  if (!category) throw new Error('the account category is missing');
  const screen = await render(SettingsCategorySections, { category });
  await userEvent.click(screen.getByRole('button', { name: 'Choose settings' }));
  await userEvent.click(screen.getByRole('button', { name: /Appearance/ }));
  const glass = screen.getByRole('switch', { name: 'Liquid glass' });
  await expect.element(glass).not.toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: 'Sync all' }));
  await expect.element(glass).toBeChecked();
  await userEvent.click(screen.getByRole('switch', { name: 'Messages swing when scrolling' }));
  expect(syncsPreference('messagePhysics')).toBe(false);
  expect(syncsPreference('glassLook')).toBe(true);
  const selection = glass.element().closest('.selection');
  if (!selection) throw new Error('the sync controls are missing');
  expect(selection.scrollWidth).toBeLessThanOrEqual(selection.clientWidth);
  const search = screen.getByRole('searchbox');
  await userEvent.fill(search, 'low-priority');
  await userEvent.click(screen.getByRole('switch', { name: 'Mute low-priority chats' }));
  expect(syncsPreference('muteLowPriority')).toBe(false);
  setPreferenceSync(['muteLowPriority'], true);
  await userEvent.fill(search, '');
  await userEvent.click(screen.getByRole('button', { name: 'Keep all local' }));
  expect(keys.some(syncsPreference)).toBe(false);
});
