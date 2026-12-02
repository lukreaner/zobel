import { afterEach, expect, test, vi } from 'vitest';

import type { ElectronBridge } from '#lib/platform/electron.js';
import { toasts } from '#lib/ui/toasts.svelte.js';

import { resetRosettaWarning, runsUnderRosetta, warnAboutRosetta } from './rosetta.js';

const openAppLink = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('#lib/platform/external-links.js', () => ({ openAppLink }));

function bridge(rosetta: boolean | undefined): ElectronBridge {
  return { zobelRosetta: rosetta } as ElectronBridge;
}

afterEach(() => {
  for (const toast of toasts.items) toasts.dismiss(toast.id);
  resetRosettaWarning();
  openAppLink.mockClear();
});

test('only the Intel app on Apple silicon counts as running through Rosetta', () => {
  expect(runsUnderRosetta(bridge(true))).toBe(true);
  expect(runsUnderRosetta(bridge(false))).toBe(false);
  expect(runsUnderRosetta(bridge(undefined))).toBe(false);
  expect(runsUnderRosetta(undefined)).toBe(false);
});

test('under Rosetta a note links to the releases, once per start', () => {
  warnAboutRosetta(bridge(true));
  warnAboutRosetta(bridge(true));
  expect(toasts.items).toHaveLength(1);
  const [note] = toasts.items;
  expect(note?.message).toContain('Apple silicon');
  note?.action?.run();
  expect(openAppLink).toHaveBeenCalledWith('https://github.com/lukreaner/zobel/releases/latest');
});

test('anywhere else there is no note', () => {
  warnAboutRosetta(bridge(false));
  warnAboutRosetta(undefined);
  expect(toasts.items).toHaveLength(0);
});
