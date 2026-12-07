import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * "Discord servers as spaces" (Sidebar): mautrix-discord files each Discord server's space under
 * the one it makes for your account, and the bar of spaces shows only spaces in no other one. It
 * also makes a space for each category of a server, inside the server's. In the fake core's
 * `discord_spaces`, Alpha is the account's space, Beta a server, Gamma one of its categories and
 * Random a channel in that category.
 */
test.use({ storageState: SIGNED_OUT });

for (const on of [true, false]) {
  test(`a bridged Discord server is ${on ? '' : 'not '}a space of its own with the setting ${on ? 'on' : 'off'}`, async ({
    page,
    installRoomCore,
  }) => {
    await installRoomCore('discord_spaces');
    await page.addInitScript((value) => {
      localStorage.setItem('sable-preferences', JSON.stringify({ discordServersAsSpaces: value }));
    }, on);
    await page.goto('/rooms');
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(nav.getByRole('treeitem', { name: 'Alpha', exact: true })).toBeVisible({
      timeout: COLD_BOOT_TIMEOUT,
    });
    // A category stays inside its server.
    await expect(nav.getByRole('treeitem', { name: 'Gamma', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('treeitem', { name: 'Beta', exact: true })).toHaveCount(on ? 1 : 0);
  });
}

test("a server's channel without a picture of its own shows the server's", async ({
  page,
  installRoomCore,
}) => {
  await installRoomCore('discord_spaces');
  await page.goto('/rooms');
  const random = page.getByRole('treeitem', { name: /^Random/ });
  await expect(random).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  const pictured = (item: typeof random) =>
    item.evaluate((element) => {
      const avatar = element.querySelector('.avatar-fallback')?.parentElement;
      return avatar?.querySelector('img, .media-image-placeholder, .media-image-content') !== null;
    });
  await expect.poll(() => pictured(random)).toBe(true);
  // A room of Matrix without a picture keeps its letter.
  expect(await pictured(page.getByRole('treeitem', { name: /^General/ }))).toBe(false);
});
