import type { Locator, Page } from '@playwright/test';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Zobel's list menu (messenger look) shows the spaces as Sable's bar of spaces does: in the
 * order they were arranged there, and in the folders they were put in.
 */
test.use({ storageState: SIGNED_OUT });
test.setTimeout(240_000);

function railLink(page: Page, name: string): Locator {
  return page
    .getByRole('navigation', { name: 'Primary navigation' })
    .getByRole('treeitem', { name, exact: true });
}

function railSpaces(page: Page): Locator {
  return page
    .getByRole('navigation', { name: 'Primary navigation' })
    .locator('.rail-slot a[href^="/space/"]');
}

test('the floating list menu shows the bar’s folders in the bar’s order', async ({
  page,
  spacesLogin,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await spacesLogin();

  // Arranged in Sable's bar: Gamma first, then Alpha and Beta in a folder.
  await page.goto('/rooms');
  await expect(railSpaces(page)).toHaveCount(3, { timeout: COLD_BOOT_TIMEOUT });
  await expect(async () => {
    await railLink(page, 'Gamma').dragTo(railLink(page, 'Alpha'), {
      targetPosition: { x: 20, y: 2 },
    });
    await expect(
      railSpaces(page).evaluateAll((links) => links.map((link) => link.getAttribute('aria-label')))
    ).resolves.toEqual(['Gamma', 'Alpha', 'Beta']);
  }).toPass({ timeout: 30_000 });
  await expect(async () => {
    await railLink(page, 'Beta').dragTo(railLink(page, 'Alpha'));
    await expect(page.getByRole('treeitem', { name: 'Alpha, Beta' })).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 30_000 });

  // The messenger look with its list menu floating at the bottom, on a phone.
  await page.goto('/settings/appearance');
  const look = page.getByRole('radiogroup', { name: 'Look' }).getByRole('radio', {
    name: 'Messenger',
  });
  await look.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(look).toBeChecked();
  const placement = page
    .getByRole('radiogroup', { name: 'List menu' })
    .getByRole('radio', { name: 'Floating at the bottom' });
  await placement.click();
  await expect(placement).toBeChecked();

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/rooms');
  const floating = page.locator('.zobel-section-switcher.floating');
  await expect(floating).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await floating.click();

  const items = page.locator('.zobel-folder-heading, .zobel-section-item');
  await expect(page.locator('.zobel-folder-heading')).toHaveText('Alpha, Beta');
  const shown = await items.evaluateAll((nodes) =>
    nodes.map((node) => {
      const text = node.querySelector('.zobel-section-label')?.textContent?.trim() ?? '';
      if (node.classList.contains('zobel-folder-heading')) return `[${text}]`;
      return node.classList.contains('zobel-in-folder') ? `  ${text}` : text;
    })
  );
  expect(shown.slice(-4)).toEqual(['Gamma', '[Alpha, Beta]', '  Alpha', '  Beta']);
  if (process.env.ZOBEL_SHOTS) {
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/list-menu-folders.png` });
  }

  // A space in a folder opens like any other.
  await page.getByRole('menuitemradio', { name: /Beta/ }).click();
  await expect(page).toHaveURL(/\/space\//);
  await expect(floating).toHaveText(/Beta/);
});
