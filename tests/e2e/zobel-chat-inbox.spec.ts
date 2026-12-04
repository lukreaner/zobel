import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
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

// In Sable's look the bar of spaces runs down the left edge, with "Rooms" in it.
test.describe("Sable's bar of spaces", () => {
  test.use({ zobelDefaults: false });

  test('a chat of low priority puts no dot on the sidebar', async ({
    page,
    homeserver,
    freshLogin,
  }) => {
    const me = await freshLogin();
    const stamp = String(Date.now());
    const registered = await registerUser(homeserver.baseUrl, `vera-${stamp}`, LOGIN_PASSWORD);
    const vera = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
    const news = await vera.createRoom({ name: `News ${stamp}`, invite: [me.userId] });
    await me.join(news);
    await me.createRoom({ name: `Paul ${stamp}` });

    await page.goto('/rooms');
    const row = page
      .locator('.room-row-wrap')
      .filter({ hasText: `News ${stamp}` })
      .first();
    await expect(row).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    await vera.sendMessage(news, `${me.userId}: neue Ausgabe`, {
      'm.mentions': { user_ids: [me.userId] },
    });
    const rooms = page.locator('a[href="/rooms"]').first();
    await expect(rooms.locator('.unread-badge')).toBeVisible({ timeout: 30_000 });

    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Low priority', exact: true }).click();
    await expect(page.locator('.zobel-low-priority')).toContainText(`News ${stamp}`);
    await expect(rooms.locator('.unread-badge')).toHaveCount(0);
    // The list itself still marks the chat.
    await expect(row.locator('.unread-badge')).toBeVisible();

    await page.goto('/settings/sidebar');
    const quiet = page.getByRole('switch', { name: 'No dot for chats of low priority' });
    await expect(quiet).toBeChecked({ timeout: COLD_BOOT_TIMEOUT });
    await quiet.click();
    await expect(quiet).not.toBeChecked();
    await page.goto('/rooms');
    await expect(rooms.locator('.unread-badge')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  });
});
