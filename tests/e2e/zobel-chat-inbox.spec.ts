import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Archive and low priority, as in Beeper: from a chat's menu into sections under the list; an
 * archived chat comes back with its next message. And a space's choice for its chats.
 */
test.use({ storageState: SIGNED_OUT, viewport: { width: 1200, height: 860 }, zobelDefaults: true });
test.setTimeout(180_000);

test('a chat is archived until its next message, another moved to low priority', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const anna = await me.createRoom({ name: `Anna ${stamp}` });
  const news = await me.createRoom({ name: `News ${stamp}` });
  await me.createRoom({ name: `Paul ${stamp}` });
  await me.sendMessage(anna, 'Hallo');
  await me.sendMessage(news, 'Newsletter');

  await page.goto('/rooms');
  const row = (name: string) =>
    page
      .locator('.room-row-wrap')
      .filter({ hasText: `${name} ${stamp}` })
      .first();
  await expect(row('Anna')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  await row('Anna').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  const archive = page.getByRole('treeitem', { name: /^Archive · 1/ });
  await expect(archive).toBeVisible();
  await expect(row('Anna')).toBeHidden();
  await archive.click();
  await expect(page.locator('.zobel-archive')).toContainText(`Anna ${stamp}`);

  await row('News').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Low priority', exact: true }).click();
  await expect(page.locator('.zobel-low-priority')).toContainText(`News ${stamp}`);

  // The next message brings the archived chat back into the list.
  await me.sendMessage(anna, 'Noch was');
  await expect(page.locator('.zobel-archive')).toHaveCount(0, { timeout: 30_000 });
  await expect(row('Anna')).toBeVisible();
});
