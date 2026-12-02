import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * "Seen" in a chat with a background, where Sable lays the composer over the bottom of the
 * chat: the button stands above the composer, not behind it.
 */
test.use({ storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 390, height: 800 } });
test.setTimeout(240_000);

test('"Seen" stays above a composer that floats over the chat', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const account = await registerUser(
    homeserver.baseUrl,
    `paula-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const other = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
  const roomId = await other.createRoom({ name: 'Mit Hintergrund', invite: [me.userId] });
  await me.join(roomId);
  for (let index = 0; index < 4; index++) {
    await other.sendMessage(roomId, `Nachricht ${String(index)}`);
  }

  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem(
      'sable-preferences',
      JSON.stringify({ ...stored, manualReadReceipts: true, chatBackgroundColor: '#223344' })
    );
  });
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  await expect(page.getByRole('feed').getByText('Nachricht 3')).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect(page.locator('.chat-background')).toHaveCount(1);
  const seen = page.getByRole('button', { name: 'Seen', exact: true });
  await expect(seen).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  const seenBox = await seen.boundingBox();
  const composerBox = await page.locator('.composer-dock').first().boundingBox();
  expect(seenBox && composerBox && seenBox.y + seenBox.height <= composerBox.y + 1).toBe(true);
  if (process.env.ZOBEL_SHOTS) {
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/seen-over-composer.png` });
  }
  // It still takes a tap.
  await seen.click();
  await expect(seen).toBeHidden();
});
