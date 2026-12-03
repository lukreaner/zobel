import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { quietFor } from './fixtures/settle';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/** kept-messages.svelte.ts writes its copies a second after the messages show. */
const KEPT_WRITE_MS = 2_000;

test.use({ storageState: SIGNED_OUT, zobelDefaults: true });

test('a message deleted after it was shown can be read again', async ({
  page,
  homeserver,
  freshLogin,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 915 });
  const me = await freshLogin();
  const registered = await registerUser(
    homeserver.baseUrl,
    `paul-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const paul = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
  await paul.setDisplayName('Paul');
  // Paul's room: here nobody but Paul may delete messages, so Sable alone offers nothing.
  const roomId = await paul.createRoom({ name: 'Pauls Raum', invite: [me.userId] });
  await me.join(roomId);
  const said = 'Das nehme ich gleich wieder zurück';
  const eventId = await paul.sendMessage(roomId, said);

  await page.goto('/home');
  const row = page.locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`).first();
  await row.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText(said).first()).toBeVisible({ timeout: 30_000 });
  await quietFor(page, KEPT_WRITE_MS);

  await paul.redact(roomId, eventId);
  await expect(page.getByText(said)).toHaveCount(0, { timeout: 20_000 });
  const view = page.getByRole('button', { name: 'View content', exact: true });
  await expect(view).toBeVisible();
  await view.click();
  await expect(page.getByText(said).first()).toBeVisible();
  await expect(page.getByText('Deleted content, shown only to you')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('revealed.png') });
});
