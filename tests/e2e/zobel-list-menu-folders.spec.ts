import type { Locator, Page } from '@playwright/test';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Zobel's list menu (messenger look) shows the spaces as Sable's bar of spaces does: in the
 * order they were arranged there, and in the folders they were put in, which open and close as
 * they do there. The bar itself can also stand in for the menu ("Bar at the left").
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
  const heading = page.locator('.zobel-folder-heading');
  await expect(heading.locator('.zobel-section-label')).toHaveText('Alpha, Beta');
  const shown = () =>
    items.evaluateAll((nodes) =>
      nodes.map((node) => {
        const text = node.querySelector('.zobel-section-label')?.textContent?.trim() ?? '';
        if (node.classList.contains('zobel-folder-heading')) return `[${text}]`;
        return node.classList.contains('zobel-in-folder') ? `  ${text}` : text;
      })
    );
  // The folder opens and closes without closing the menu; Sable's bar keeps which are open.
  if (await heading.getByText('closed').count()) await heading.click();
  await expect.poll(async () => (await shown()).slice(-4)).toEqual([
    'Gamma',
    '[Alpha, Beta]',
    '  Alpha',
    '  Beta',
  ]);
  if (process.env.ZOBEL_SHOTS) {
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/list-menu-folders.png` });
  }
  await heading.click();
  await expect.poll(async () => (await shown()).slice(-2)).toEqual(['Gamma', '[Alpha, Beta]']);
  await expect(heading).toContainText('closed');
  if (process.env.ZOBEL_SHOTS) {
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/list-menu-folder-closed.png` });
  }
  await heading.click();
  await expect(page.locator('.zobel-section-item.zobel-in-folder')).toHaveCount(2);

  // A space in a folder opens like any other.
  await page.getByRole('menuitemradio', { name: /Beta/ }).click();
  await expect(page).toHaveURL(/\/space\//);
  await expect(floating).toHaveText(/Beta/);
});

test('the bar of spaces can stand in for the list menu', async ({ page, spacesLogin }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await spacesLogin();

  await page.goto('/settings/appearance');
  const look = page.getByRole('radiogroup', { name: 'Look' }).getByRole('radio', {
    name: 'Messenger',
  });
  await look.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(look).toBeChecked();
  const placement = page
    .getByRole('radiogroup', { name: 'List menu' })
    .getByRole('radio', { name: 'Bar at the left' });
  await placement.click();
  await expect(placement).toBeChecked();

  await page.goto('/rooms');
  // Sable's bar with the spaces, and the list of chats without the list menu.
  await expect(railSpaces(page)).toHaveCount(3, { timeout: COLD_BOOT_TIMEOUT });
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-zobel-look', 'messenger');
  await expect(root).toHaveAttribute('data-zobel-list-menu', 'rail');
  await expect(page.locator('.zobel-section-switcher')).toHaveCount(0);
  const width = await page
    .locator('nav.rail')
    .first()
    .evaluate((node) => node.getBoundingClientRect().width);
  expect(width).toBeGreaterThan(40);
  if (process.env.ZOBEL_SHOTS) {
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/list-menu-rail.png` });
  }

  // A space in the bar opens its list, as in Sable.
  await railLink(page, 'Beta').click();
  await expect(page).toHaveURL(/\/space\//);

  // On a phone the bar sits beside the list as in Sable's look.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/rooms');
  await expect(railSpaces(page)).toHaveCount(3, { timeout: COLD_BOOT_TIMEOUT });
  await expect(page.locator('.zobel-section-switcher')).toHaveCount(0);
  if (process.env.ZOBEL_SHOTS) {
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/list-menu-rail-phone.png` });
  }
});
