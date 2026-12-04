import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * "Hide what bridges write themselves" (Settings → Timeline, `src/lib/zobel/bridge-bots.svelte.ts`):
 * in a chat bridged from another network, what the bridge's own bot posts is left out.
 */
test.use({ storageState: SIGNED_OUT, viewport: { width: 1100, height: 800 } });
test.setTimeout(240_000);

test('the bot of a bridge can be hidden, the people it relays stay', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const account = async (name: string): Promise<MatrixAdmin> => {
    const registered = await registerUser(
      homeserver.baseUrl,
      `${name.toLowerCase().replaceAll(' ', '-')}-${stamp}`,
      LOGIN_PASSWORD
    );
    const user = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
    await user.setDisplayName(name);
    return user;
  };
  const bot = await account('Signal bridge bot');
  const paul = await account('Paul');

  // A chat as a Signal bridge sets it up: the bot owns it and says so in the bridge state.
  const roomId = await bot.createRoom({ name: `Paul ${stamp}`, invite: [me.userId, paul.userId] });
  await me.join(roomId);
  await paul.join(roomId);
  await bot.sendStateEvent(roomId, 'm.bridge', `signal-${stamp}`, {
    bridgebot: bot.userId,
    creator: bot.userId,
    protocol: { id: 'signal', displayname: 'Signal' },
    channel: { id: stamp, displayname: 'Paul' },
  });
  await bot.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.notice',
    body: 'Successfully plumbed this room',
  });
  await paul.sendMessage(roomId, 'Hallo von Paul');
  await bot.sendStateEvent(roomId, 'm.room.topic', '', { topic: 'Signal private chat' });
  await me.sendMessage(roomId, 'Hallo zurück');
  await paul.sendMessage(roomId, 'Bis später');

  const room = `/rooms/${encodeURIComponent(roomId)}`;
  await page.goto(room);
  const feed = page.getByRole('feed');
  await expect(feed.getByText('Hallo von Paul', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  // Off by default: the bridge's notice and its change of the topic are there, as in Sable.
  await expect(feed.getByText('Successfully plumbed this room')).toBeVisible();
  await expect(feed.getByText('Signal private chat')).toBeVisible();

  await page.goto('/settings/timeline');
  const hide = page.getByRole('switch', { name: 'Hide what bridges write themselves' });
  await hide.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(hide).toBeChecked();

  await page.goto(room);
  await expect(feed.getByText('Hallo von Paul', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect(feed.getByText('Hallo zurück', { exact: true })).toBeVisible();
  await expect(feed.getByText('Successfully plumbed this room')).toHaveCount(0);
  await expect(feed.getByText('Signal private chat')).toHaveCount(0);

  // What the bot wrote stays readable from a note under the timeline, until it is read.
  const note = page.getByRole('button', { name: '1 hidden message from the bridge' });
  await note.click();
  await expect(page.locator('.bridge-notes-panel')).toContainText('Successfully plumbed this room');
  await page.locator('.bridge-notes-panel').getByRole('button', { name: 'OK' }).click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await expect(feed.getByText('Bis später')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(note).toHaveCount(0);
});

/**
 * "Hide when a bridge's bot has read" (Settings → Timeline, on by default): many bridges have
 * their bot read each message once it has reached the other network. Its face is left out of
 * who has read a message; the people on the other side stay.
 */
test("a bridge bot's read receipt is left out, the people's stay", async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const account = async (name: string): Promise<MatrixAdmin> => {
    const registered = await registerUser(
      homeserver.baseUrl,
      `${name.toLowerCase().replaceAll(' ', '-')}-${stamp}`,
      LOGIN_PASSWORD
    );
    const user = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
    await user.setDisplayName(name);
    return user;
  };
  const bot = await account('Signal bridge bot');
  const paul = await account('Paul');
  const roomId = await bot.createRoom({ name: `Paul ${stamp}`, invite: [me.userId, paul.userId] });
  await me.join(roomId);
  await paul.join(roomId);
  await bot.sendStateEvent(roomId, 'm.bridge', `signal-${stamp}`, {
    bridgebot: bot.userId,
    creator: bot.userId,
    protocol: { id: 'signal', displayname: 'Signal' },
    channel: { id: stamp, displayname: 'Paul' },
  });
  await paul.sendMessage(roomId, 'Hallo von Paul');
  const mine = await me.sendMessage(roomId, 'Hallo zurück');
  for (const reader of [bot, paul]) {
    await reader.request(
      'POST',
      `client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(mine)}`,
      {}
    );
  }

  const room = `/rooms/${encodeURIComponent(roomId)}`;
  await page.goto(room);
  const message = page.locator('.message').filter({ hasText: 'Hallo zurück' });
  await expect(message).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  const faces = message.locator('.face-slot');
  await expect(faces).toHaveCount(1, { timeout: 30_000 });
  await expect(faces.getByRole('button', { name: /Paul/ })).toBeVisible();

  await page.goto('/settings/timeline');
  const hide = page.getByRole('switch', { name: "Hide when a bridge's bot has read" });
  await expect(hide).toBeChecked({ timeout: COLD_BOOT_TIMEOUT });
  await hide.click();
  await expect(hide).not.toBeChecked();

  await page.goto(room);
  await expect(message).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(faces).toHaveCount(2, { timeout: 30_000 });
  await expect(faces.getByRole('button', { name: /Signal bridge bot/ })).toBeVisible();
});
