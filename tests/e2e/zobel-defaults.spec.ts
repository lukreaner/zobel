import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Where Zobel starts out (`src/lib/zobel/defaults.ts`), and where a chat opened from a
 * notification is shown (`src/lib/zobel/notified-room.ts`).
 */
test.use({ storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 412, height: 915 } });
test.setTimeout(300_000);

async function directChat(homeserverUrl: string, me: MatrixAdmin, name: string) {
  const account = await registerUser(
    homeserverUrl,
    `${name.toLowerCase()}-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const other = new MatrixAdmin(homeserverUrl, account.accessToken, account.userId);
  await other.setDisplayName(name);
  const roomId = await other.createRoom({ preset: 'trusted_private_chat', invite: [me.userId] });
  await me.join(roomId);
  await me.request('PUT', `client/v3/user/${encodeURIComponent(me.userId)}/account_data/m.direct`, {
    [other.userId]: [roomId],
  });
  const eventId = await other.sendMessage(roomId, 'Bist du schon da?');
  return { roomId, eventId };
}

test.describe('as Zobel starts out', () => {
  test.use({ zobelDefaults: true });

  test('the messenger look with its list menu at the bottom and messages in bubbles', async ({
    page,
    homeserver,
    freshLogin,
  }) => {
    const me = await freshLogin();
    const { roomId } = await directChat(homeserver.baseUrl, me, 'Mira');
    await page.goto(`/direct/${encodeURIComponent(roomId)}`);
    await expect(page.locator('.timeline-viewport').getByText('Bist du schon da?')).toBeVisible({
      timeout: COLD_BOOT_TIMEOUT,
    });
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-zobel-look', 'messenger');
    await expect(root).toHaveAttribute('data-zobel-list-menu', 'bottom');
    await expect(page.locator('.items.layout-bubble')).toBeVisible();

    // Sable's look is one choice away, and brings Sable's own values back with it.
    await page.goto('/settings/appearance');
    await page
      .getByRole('radiogroup', { name: 'Look' })
      .getByRole('radio', { name: 'Sable' })
      .click({ timeout: COLD_BOOT_TIMEOUT });
    await expect(root).toHaveAttribute('data-zobel-look', 'sable');
    await page.goto(`/direct/${encodeURIComponent(roomId)}`);
    await expect(page.locator('.timeline-viewport').getByText('Bist du schon da?')).toBeVisible({
      timeout: COLD_BOOT_TIMEOUT,
    });
    await expect(page.locator('.items.layout-modern')).toBeVisible();
  });
});

test('a notification opens a direct chat under Home for someone who reads there', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('sable-preferences', JSON.stringify({ showHome: true }));
  });
  const me = await freshLogin();
  const { roomId, eventId } = await directChat(homeserver.baseUrl, me, 'Jonas');

  // The reader opens the chat from Home once, as they always do.
  await page.goto(`/home/${encodeURIComponent(roomId)}`);
  await expect(page.locator('.timeline-viewport').getByText('Bist du schon da?')).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });

  // The app is started anew from a notification, the way Android opens it.
  await page.goto(`/to/${encodeURIComponent(roomId)}?notified=${encodeURIComponent(eventId)}`);
  await expect(page.locator('.timeline-viewport').getByText('Bist du schon da?')).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect(page).toHaveURL(/\/home\//);
});
