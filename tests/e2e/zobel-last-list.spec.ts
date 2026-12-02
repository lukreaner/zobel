import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/** Zobel starts in the list of chats that was open last (setting "Reopen the last list"). */
test.use({ storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 390, height: 800 } });
test.setTimeout(240_000);

test('the app starts again in the list that was open last', async ({ page, freshLogin }) => {
  await freshLogin();

  await page.goto('/direct');
  await expect(page.locator('main').first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  // Pages outside the lists leave the list as it was.
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/settings/, { timeout: COLD_BOOT_TIMEOUT });

  await page.goto('/');
  await expect(page).toHaveURL(/\/direct$/, { timeout: COLD_BOOT_TIMEOUT });

  // Switched off, the app starts as Sable does.
  await page.goto('/settings/sidebar');
  const setting = page.getByRole('switch', { name: 'Reopen the last list' });
  await setting.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(setting).not.toBeChecked();
  await page.goto('/');
  await expect(page).toHaveURL(/\/(rooms|home)$/, { timeout: COLD_BOOT_TIMEOUT });
});
