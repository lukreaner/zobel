// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import { canChooseSync, PREFERENCE_KEYS, REPLACED_SETTINGS } from './definitions.js';
import { SETTINGS_ACCOUNT_DATA_TYPE, syncBaseKey } from './sync-keys.js';

afterEach(() => {
  localStorage.clear();
  vi.resetModules();
});

async function load() {
  const prefs = await import('./preferences.svelte.js');
  const { settingsDocument } = await import('./sync-documents.js');
  const snapshot = () =>
    settingsDocument.snapshot().content as { settings: Record<string, unknown> };
  return { ...prefs, snapshot, adopt: settingsDocument.adopt };
}

test('the picker covers every selectable preference once, including custom panels', async () => {
  const { syncGroups } = await import('./sync-groups.js');
  const keys = syncGroups.flatMap((group) => group.choices.map((item) => item.key));
  expect(keys.toSorted()).toEqual(
    PREFERENCE_KEYS.filter((key) => canChooseSync(key) && !REPLACED_SETTINGS[key]).sort()
  );
});

test('the local choice survives remote changes, unrelated uploads, restart and account switches', async () => {
  const desktop = await load();
  desktop.selectPreferenceAccount('A');
  desktop.setPreference('settingsSync', true);
  desktop.setPreference('theme', 'dark');
  desktop.setPreferenceSync(['theme', 'sidebarThreadLimit'], false);
  desktop.setPreference('theme', 'light');
  desktop.setPreference('sidebarThreadLimit', 1);
  expect(desktop.snapshot().settings).toEqual({ theme: 'dark' });
  desktop.adopt({
    ...desktop.snapshot(),
    settings: { theme: 'system', sidebarThreadLimit: 9, muteLowPriority: false },
  });
  expect(desktop.preferences).toMatchObject({
    theme: 'light',
    sidebarThreadLimit: 1,
    muteLowPriority: false,
  });
  desktop.setPreference('muteLowPriority', true);
  expect(desktop.snapshot().settings).toEqual({
    theme: 'system',
    sidebarThreadLimit: 9,
    muteLowPriority: true,
  });
  vi.resetModules();
  const restored = await load();
  expect(restored.preferences.theme).toBe('light');
  expect(restored.snapshot().settings.theme).toBe('system');
  restored.selectPreferenceAccount('B');
  expect(restored.syncsPreference('theme')).toBe(true);
  expect(restored.snapshot().settings).toEqual({});
  restored.selectPreferenceAccount('A');
  expect(restored.syncsPreference('theme')).toBe(false);
  restored.setPreferenceSync(['theme', 'sidebarThreadLimit'], true);
  expect(restored.preferences).toMatchObject({ theme: 'system', sidebarThreadLimit: 9 });
});

test('two devices opt into visual choices independently and can override just one', async () => {
  const phone = await load();
  phone.selectPreferenceAccount('phone');
  phone.setPreference('settingsSync', true);
  phone.setPreference('glassLook', 'all');
  phone.setPreference('messagePhysics', 'light');
  expect(phone.snapshot().settings).toEqual({});
  phone.setPreferenceSync(['glassLook', 'messagePhysics'], true);
  const remote = phone.snapshot();
  expect(remote.settings).toEqual({ 'zobel.glassLook': 'all', 'zobel.messagePhysics': 'light' });
  vi.resetModules();
  const tablet = await load();
  tablet.selectPreferenceAccount('tablet');
  tablet.setPreference('glassLook', 'bars');
  tablet.adopt(remote);
  expect(tablet.preferences.glassLook).toBe('bars');
  expect(tablet.snapshot()).toEqual(remote);
  tablet.setPreferenceSync(['glassLook', 'messagePhysics'], true);
  expect(tablet.preferences).toMatchObject({ glassLook: 'all', messagePhysics: 'light' });
  tablet.setPreferenceSync(['messagePhysics'], false);
  tablet.setPreference('messagePhysics', 'off');
  tablet.setPreference('glassLook', 'bars');
  phone.adopt(tablet.snapshot());
  expect(phone.preferences).toMatchObject({ glassLook: 'bars', messagePhysics: 'light' });
});

test('a selection made before enabling sync never uploads the excluded device value', async () => {
  const app = await load();
  app.selectPreferenceAccount('A');
  app.setPreference('quickCss', 'private');
  app.setPreferenceSync(['quickCss'], false);
  app.setPreference('settingsSync', true);
  expect(app.snapshot().settings).toEqual({});
  localStorage.setItem(
    syncBaseKey('A', SETTINGS_ACCOUNT_DATA_TYPE),
    JSON.stringify({ settings: { theme: 'dark' } })
  );
  app.setPreference('settingsSync', false);
  app.setPreference('theme', 'light');
  app.setPreferenceSync(['theme'], false);
  app.setPreference('settingsSync', true);
  expect(app.snapshot().settings).toEqual({ theme: 'dark' });
});

test('old layout values survive an upgrade and legacy clock keys follow the same override', async () => {
  localStorage.setItem('sable-preferences', JSON.stringify({ chatLook: 'messenger' }));
  localStorage.setItem('sable-account-preferences', JSON.stringify({ A: { schema: 1 } }));
  const app = await load();
  app.selectPreferenceAccount('A');
  expect(app.preferences.chatLook).toBe('messenger');
  app.setPreferenceSync(['clockFormat', 'weekStartDay'], false);
  app.setPreference('clockFormat', '24');
  app.setPreference('weekStartDay', 'saturday');
  expect(app.snapshot().settings).toEqual({});
  app.adopt({ ...app.snapshot(), settings: { hour24Clock: false, weekStart: 'monday' } });
  expect(app.preferences).toMatchObject({ clockFormat: '24', weekStartDay: 'saturday' });
  app.setPreferenceSync(['clockFormat', 'weekStartDay'], true);
  expect(app.preferences).toMatchObject({ clockFormat: 'system', weekStartDay: 'monday' });
});

test('device permissions, gateway credentials and locked settings cannot be selected', async () => {
  const app = await load();
  app.applyDeploymentLocks({ glassLook: 'off' });
  app.setPreference('pushVapidKey', 'private');
  app.setPreference('systemNotifications', true);
  app.setPreferenceSync(['glassLook', 'systemNotifications', 'pushVapidKey', 'settingsSync'], true);
  expect(app.snapshot().settings).toEqual({});
  app.adopt({
    ...app.snapshot(),
    settings: {
      'zobel.systemNotifications': false,
      systemNotifications: false,
      'zobel.glassLook': 'all',
    },
  });
  expect(app.preferences).toMatchObject({ glassLook: 'off', systemNotifications: true });
  expect(app.syncsPreference('glassLook')).toBe(false);
});
