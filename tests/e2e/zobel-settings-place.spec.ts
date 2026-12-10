import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Back from a page of the settings on a phone, the list is where it was scrolled to
 * (`src/lib/zobel/settings-list-place.ts`): Sable builds it anew, at its top.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});

test('back from a page of the settings, the list is where it was', async ({ page, freshLogin }) => {
  await freshLogin();
  await page.goto('/settings');
  const list = page.locator('.settings-nav-list');
  await expect(list).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await list.evaluate((element) => {
    element.scrollTop = 400;
  });
  const before = await list.evaluate((element) => element.scrollTop);
  expect(before).toBeGreaterThan(300);

  // Dispatched, so that nothing scrolls the entry into view on the way.
  await page
    .locator('.settings-nav-item')
    .filter({ hasText: 'Timeline' })
    .first()
    .dispatchEvent('click');
  await expect(page.locator('.settings-content')).toBeVisible();
  await page.locator('.settings-content .section-bar button').first().click();
  await expect(list).toBeVisible();
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(before);
});
