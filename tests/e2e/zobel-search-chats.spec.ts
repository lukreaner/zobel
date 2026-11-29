import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Message search also finds chats and people by name (`src/lib/zobel/ChatMatches.svelte`), so the
 * search button of the floating list menu is one place to look for anything.
 */
test.use({ storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 412, height: 915 } });
test.setTimeout(240_000);

test('typing a name into search offers the chat of that name', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const roomId = await me.createRoom({ name: `Kegelrunde ${stamp}` });
  await me.sendMessage(roomId, 'Wer kommt am Freitag?');
  await me.createRoom({ name: `Lesekreis ${stamp}` });

  await page.goto('/search');
  const field = page.locator('.search-view input').first();
  await expect(field).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  // Nothing typed: the page is Sable's own.
  await expect(page.locator('.zobel-chat-matches')).toHaveCount(0);

  await field.fill('kegel');
  const matches = page.getByRole('region', { name: 'Chats and people' });
  await expect(matches.getByRole('link')).toHaveCount(1, { timeout: COLD_BOOT_TIMEOUT });
  await expect(matches.getByRole('link')).toContainText(`Kegelrunde ${stamp}`);

  await matches.getByRole('link').tap();
  await expect(page).toHaveURL(new RegExp(`/rooms/${encodeURIComponent(roomId)}$`));
  await expect(page.getByText('Wer kommt am Freitag?', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
});
