// @vitest-environment happy-dom
import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock('@tauri-apps/plugin-os', () => ({ type: vi.fn() }));
import { invoke, isTauri } from '@tauri-apps/api/core';
import { type as osType } from '@tauri-apps/plugin-os';
import AppIconSettings from '#lib/features/settings/AppIconSettings.svelte';
import wink from './app-icons/wink.svg';
import sticker from './app-icons/sticker.svg';

import {
  ZOBEL_APP_ICON_PREVIEWS,
  ZOBEL_APP_ICONS,
  zobelAppIconLabel,
  zobelAppIconsFirst,
} from './app-icons.js';

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(osType).mockReturnValue('android');
  vi.mocked(invoke).mockImplementation((command) => {
    // The plugin lists the icons sorted by ID.
    if (command === 'plugin:app-icon|get_available_icons')
      return Promise.resolve([
        'pride',
        'propeller',
        'zobel_doze',
        'zobel_duo',
        'zobel_echo',
        'zobel_lineart',
        'zobel_moon',
        'zobel_papercut',
        'zobel_sticker',
      ]);
    if (command === 'plugin:app-icon|get_current_icon') return Promise.resolve('zobel_papercut');
    return Promise.resolve(undefined);
  });
});

test('every Zobel launcher choice has a preview and a name', () => {
  expect(ZOBEL_APP_ICONS.slice(0, 5)).toEqual([
    'zobel_echo',
    'zobel_moon',
    'zobel_doze',
    'zobel_duo',
    'zobel_sticker',
  ]);
  for (const icon of ZOBEL_APP_ICONS) {
    expect(ZOBEL_APP_ICON_PREVIEWS[icon], icon).toBeTruthy();
    expect(zobelAppIconLabel(icon), icon).not.toMatch(/^zobel\./);
  }
  expect(zobelAppIconLabel('pride')).toBeUndefined();
});

test("the default icon's preview is Zobel's main icon, and Sable's own is offered as Sable", () => {
  expect(ZOBEL_APP_ICON_PREVIEWS.primary).toBe(wink);
  expect(ZOBEL_APP_ICON_PREVIEWS.zobel_sticker).toBe(sticker);
  expect(ZOBEL_APP_ICONS).not.toContain('zobel_wink');
  expect(ZOBEL_APP_ICON_PREVIEWS.zobel_sable).toMatch(/default/);
  expect(zobelAppIconLabel('zobel_sable')).toBe('Sable');
});

test("Zobel's icons come first, in their own order", () => {
  expect(zobelAppIconsFirst(['cuba', 'zobel_pixel', 'pride', 'zobel_papercut'])).toEqual([
    'zobel_papercut',
    'zobel_pixel',
    'cuba',
    'pride',
  ]);
});

test("the app icon picker offers Zobel's icons after the default, with pictures and names", async () => {
  render(AppIconSettings);
  const trigger = await screen.findByRole('combobox', { name: 'App icon' });
  expect(trigger).toHaveTextContent('Paper cut');

  await userEvent.setup().click(trigger);
  await vi.waitFor(() => {
    expect(screen.getAllByRole('option')).toHaveLength(10);
  });
  const choices = screen.getAllByRole('option');
  expect(choices.map((choice) => choice.textContent.trim())).toEqual([
    'Wink (Default)',
    'Echo',
    'Night watch',
    'Doze',
    'Duo',
    'Sticker',
    'Paper cut',
    'Line art',
    'Pride',
    'Propeller',
  ]);
  expect(choices.every((choice) => choice.querySelector('.select-item-image') !== null)).toBe(true);

  await userEvent.setup().click(screen.getByRole('option', { name: 'Doze' }));
  await vi.waitFor(() => {
    expect(invoke).toHaveBeenCalledWith('plugin:app-icon|set_icon', {
      request: { icon: 'zobel_doze' },
    });
  });
});
