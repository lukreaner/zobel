import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Where Zobel starts (`src/lib/zobel/start-page.ts`): on a phone with the list of chats, and only
 * where a chat opens next to the list in the chat that was open last, as Sable does everywhere.
 */
test.use({ storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 412, height: 915 } });
test.setTimeout(240_000);

test('a phone starts with the list of chats, the split view with the last chat', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Zuletzt ${String(Date.now())}` });
  await me.sendMessage(roomId, 'Zuletzt offen');
  const room = new RegExp(`/rooms/${encodeURIComponent(roomId)}$`);

  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  await expect(page.getByText('Zuletzt offen', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });

  // Starting again, as after the app was closed.
  await page.goto('/');
  await expect(page).toHaveURL(/\/rooms$/, { timeout: COLD_BOOT_TIMEOUT });
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  // The chats tab is the current one on this list too.
  await expect(
    page.locator('.navigation-panel .mobile-tools a.mobile-tool').first()
  ).toHaveAttribute('aria-current', 'page');

  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto('/');
  await expect(page).toHaveURL(room, { timeout: COLD_BOOT_TIMEOUT });
});
