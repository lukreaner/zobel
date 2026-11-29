import type { Page } from '@playwright/test';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * A chat without a picture shows its people in the messenger look (`src/lib/zobel/chat-faces.ts`,
 * `crates/sable-core/src/view/zobel_faces.rs`): the other person of a chat bridged from another
 * network, the people of a group, or the first letter of the name. Sable shows the room symbol.
 */
test.use({ storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 412, height: 915 } });
test.setTimeout(240_000);

const SHOTS = process.env.ZOBEL_SHOTS;

/** A red square, as a picture for a profile. */
const PICTURE = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKUlEQVR42u3NsQkAAAgDsB7W//Esr3AQAtmTaU9FIBAIBAKBQCAQfAkWAwwATPGfc7wAAAAASUVORK5CYII='
  ),
  (character) => character.charCodeAt(0)
);

function row(page: Page, roomId: string) {
  return page.locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`).first();
}

test('chats without a picture show their people instead of the room symbol', async ({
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
  const anna = await account('Anna');
  const picture = await paul.uploadMedia(PICTURE, 'image/png', 'paul.png');
  await paul.request('PUT', `client/v3/profile/${encodeURIComponent(paul.userId)}/avatar_url`, {
    avatar_url: picture,
  });

  // A chat with one person as a bridge sets it up: no direct chat to Matrix, the bot in it.
  const bridged = await bot.createRoom({ name: `Paul ${stamp}`, invite: [me.userId, paul.userId] });
  await me.join(bridged);
  await paul.join(bridged);
  await bot.sendStateEvent(bridged, 'm.bridge', `signal-${stamp}`, {
    bridgebot: bot.userId,
    protocol: { id: 'signal', displayname: 'Signal' },
    channel: { id: stamp, displayname: 'Paul' },
  });
  await bot.sendEvent(bridged, 'm.room.message', { msgtype: 'm.notice', body: 'Portal created' });
  await paul.sendMessage(bridged, 'Hallo von Paul');

  const group = await me.createRoom({
    name: `Wandern ${stamp}`,
    invite: [paul.userId, anna.userId],
  });
  await paul.join(group);
  await anna.join(group);
  await paul.sendMessage(group, 'Samstag?');
  await anna.sendMessage(group, 'Bin dabei');

  const alone = await me.createRoom({ name: `Notizen ${stamp}` });
  await me.sendMessage(alone, 'Milch kaufen');

  // Sable's look stays as it is: a symbol or a letter, nobody's picture.
  await page.goto('/home');
  await expect(row(page, bridged)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(row(page, bridged).locator('.room-avatar .avatar-root img')).toHaveCount(0);
  await expect(row(page, group).locator('.group-avatar')).toHaveCount(0);

  await page.goto('/settings/appearance');
  const look = page
    .getByRole('radiogroup', { name: 'Look' })
    .getByRole('radio', { name: 'Messenger' });
  await look.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(look).toBeChecked();
  await page.goto('/home');
  await expect(row(page, bridged)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  // One other person: their picture, not the bot's and not a group of the two.
  const face = row(page, bridged).locator('.room-avatar .avatar-root');
  await expect(face).toHaveCount(1);
  await expect(face).not.toHaveClass(/glyph/);
  await expect(face.locator('img')).toBeVisible();
  await expect(row(page, bridged).locator('.glyph, .group-avatar')).toHaveCount(0);

  // Several: two of them, as Sable draws a direct chat of several.
  await expect(row(page, group).locator('.group-avatar .avatar-root')).toHaveCount(2);

  // Nobody else: the first letter of the chat's name.
  await expect(row(page, alone).locator('.room-avatar .avatar-fallback')).toHaveText('N');
  await expect(row(page, alone).locator('.glyph')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/chat-faces.png` });

  // The header of the chat is given that person too. Sable only shows it on wider screens.
  await row(page, bridged).tap();
  await expect(page.getByRole('feed').getByText('Hallo von Paul', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect(page.locator('.room-header .room-avatar img')).toHaveCount(1);
});
