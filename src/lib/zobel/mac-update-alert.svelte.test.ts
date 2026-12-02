// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import Harness from '#lib/features/sidebar/DesktopUpdateAlertHarness.test.svelte';
import { preferences } from '#lib/settings/preferences.svelte.js';

const openAppLink = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('#lib/platform/external-links.js', () => ({ openAppLink }));

const latestVersion = vi.fn<() => Promise<string | null>>();

beforeEach(() => {
  preferences.autoUpdateCheck = true;
  vi.stubEnv('VITE_APP_VERSION', '0.21.0');
  vi.stubGlobal('__SABLE_AUTO_UPDATE__', false);
  vi.stubGlobal('sableElectron', { platform: 'darwin', zobelArch: 'arm64', latestVersion });
  latestVersion.mockResolvedValue('0.22.0');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  openAppLink.mockClear();
});

test('the Mac app tells of a new release and downloads its disk image', async () => {
  render(Harness);
  expect(await screen.findByText(/Zobel 0\.22\.0 is out/)).toBeInTheDocument();
  expect(screen.queryByText(/package manager/)).not.toBeInTheDocument();
  await fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  expect(openAppLink).toHaveBeenCalledWith(
    'https://github.com/lukreaner/zobel/releases/download/zobel-v0.22.0/zobel-0.22.0-arm64.dmg'
  );
});
