import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

test.use({ storageState: SIGNED_OUT, zobelDefaults: true });

async function someone(baseUrl: string, name: string): Promise<MatrixAdmin> {
  const stamp = String(Date.now());
  const registered = await registerUser(baseUrl, `${name.toLowerCase()}-${stamp}`, LOGIN_PASSWORD);
  const user = new MatrixAdmin(baseUrl, registered.accessToken, registered.userId);
  await user.setDisplayName(name);
  return user;
}

test('"New chat" can start a conversation without encryption', async ({
  page,
  homeserver,
  freshLogin,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const me = await freshLogin();
  const paul = await someone(homeserver.baseUrl, 'Paul');

  await page.goto('/home');
  await page
    .getByText('Find or join', { exact: true })
    .first()
    .click({ timeout: COLD_BOOT_TIMEOUT });
  const dialog = page.getByRole('dialog');
  const encrypted = dialog.getByRole('switch', { name: 'Encrypted', exact: true });
  await expect(encrypted).toBeChecked();
  await encrypted.click();
  await expect(encrypted).not.toBeChecked();
  await dialog.getByRole('combobox').fill(paul.userId);
  await page.screenshot({ path: testInfo.outputPath('new-chat.png') });
  await dialog.getByRole('option').first().click({ timeout: 20_000 });

  await expect(page).toHaveURL(/\/direct\/[^/]+$/, { timeout: 20_000 });
  const roomId = decodeURIComponent(page.url().split('/direct/')[1] ?? '');
  const rooms = await me.request<{ joined_rooms: string[] }>('GET', 'client/v3/joined_rooms');
  // The path holds the room's ID; a chat opened by alias would not be among the joined rooms.
  expect(rooms.joined_rooms).toContain(roomId);
  const room = roomId;
  const state = await me.request<{ type: string }[]>(
    'GET',
    `client/v3/rooms/${encodeURIComponent(room)}/state`
  );
  expect(state.some((event) => event.type === 'm.room.member')).toBe(true);
  expect(state.some((event) => event.type === 'm.room.encryption')).toBe(false);
});

test('who is typing can show below "Seen"', async ({ page, homeserver, freshLogin }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 915 });
  const me = await freshLogin();
  const paul = await someone(homeserver.baseUrl, 'Paul');
  const roomId = await me.createRoom({ name: 'Typing', invite: [paul.userId] });
  await paul.join(roomId);
  await paul.sendMessage(roomId, 'Hallo, bist du da?');

  await page.goto('/settings/privacy');
  const manual = page.getByRole('switch', { name: 'Mark chats as read by hand', exact: true });
  await manual.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(manual).toBeChecked();
  await page.goto('/settings/timeline');
  const below = page.getByRole('switch', { name: 'Typing below “Seen”', exact: true });
  await below.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(below).toBeChecked();

  await page.goto('/home');
  await page
    .locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`)
    .first()
    .tap({ timeout: COLD_BOOT_TIMEOUT })
    .catch(() =>
      page
        .locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`)
        .first()
        .click()
    );
  const seen = page.locator('.seen-bar:not(.expected) .seen-button');
  await expect(seen).toBeVisible({ timeout: 30_000 });

  await paul.request(
    'PUT',
    `client/v3/rooms/${encodeURIComponent(roomId)}/typing/${encodeURIComponent(paul.userId)}`,
    {
      typing: true,
      timeout: 30_000,
    }
  );
  const typing = page.locator('.seen-bar .below .typing');
  await expect(typing).toContainText('Paul', { timeout: 20_000 });
  await expect(page.locator('.timeline-foot .typing')).toHaveCount(0);
  const button = await seen.boundingBox();
  const line = await typing.boundingBox();
  if (!button || !line) throw new Error('The button or the typing line has no box');
  expect(line.y).toBeGreaterThan(button.y + button.height - 1);
  await page.screenshot({ path: testInfo.outputPath('typing-below.png') });

  await seen.click();
  await expect(seen).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('.timeline-foot .typing')).toContainText('Paul');
});
