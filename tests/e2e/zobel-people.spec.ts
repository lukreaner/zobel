import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * One person, one chat (`src/lib/zobel/people`): two bridged chats with the same person become
 * one row and one history (the network shows in the names of the bridge's accounts), written to over the network that is chosen.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(300_000);

test('chats with one person on two networks become one', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const shot = async (name: string): Promise<void> => {
    if (!process.env.ZOBEL_SHOTS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/${name}.png` });
  };
  const me = await freshLogin();
  const chat = async (user: string) => {
    const account = await registerUser(
      homeserver.baseUrl,
      `${user}-${String(Date.now())}`,
      LOGIN_PASSWORD
    );
    const lena = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
    await lena.setDisplayName('Lena');
    const roomId = await lena.createRoom({ name: 'Lena', invite: [me.userId] });
    await me.join(roomId);
    return { lena, roomId };
  };
  const whatsapp = await chat('whatsapp_lena');
  const signal = await chat('signal_lena');
  await whatsapp.lena.sendMessage(whatsapp.roomId, 'Eins auf WhatsApp');
  await signal.lena.sendMessage(signal.roomId, 'Zwei auf Signal');
  await me.sendMessage(whatsapp.roomId, 'Drei von mir auf WhatsApp');
  await signal.lena.sendMessage(signal.roomId, 'Vier auf Signal');

  await page.goto('/home');
  const rows = page.locator('.room-row-wrap').filter({ hasText: 'Lena' });
  await expect(rows).toHaveCount(2, { timeout: COLD_BOOT_TIMEOUT });
  await rows.first().locator('a').first().dispatchEvent('contextmenu', { button: 2 });
  await page.getByRole('menuitem', { name: 'Join with their other chats …' }).click();
  const sheet = page.getByRole('dialog', { name: 'One person, one chat' });
  // The same name on another network is chosen already.
  await expect(sheet.getByRole('checkbox', { name: /Lena/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await shot('people-sheet');
  await sheet.getByRole('button', { name: 'Join' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Vier auf Signal');
  await shot('people-list');

  await rows.locator('a').first().click();
  const messages = page.locator('.window-rows .message');
  const texts = () =>
    messages.evaluateAll((all) =>
      all
        .map((entry) => entry.querySelector('.formatted-body')?.textContent?.trim() ?? '')
        .filter((text) => text !== '')
    );
  await expect
    .poll(texts, { timeout: COLD_BOOT_TIMEOUT })
    .toEqual([
      'Eins auf WhatsApp',
      'Zwei auf Signal',
      'Drei von mir auf WhatsApp',
      'Vier auf Signal',
    ]);
  const networks = page.getByRole('group', { name: 'Write via' });
  await expect(networks.getByRole('button', { name: 'Signal' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await shot('people-chat');

  // A message that comes in on the other network appears here at once.
  await whatsapp.lena.sendMessage(whatsapp.roomId, 'Fünf auf WhatsApp');
  await expect.poll(async () => (await texts()).at(-1)).toBe('Fünf auf WhatsApp');

  // What was begun goes along to the other network, and is sent there.
  const field = page.locator('.composer [contenteditable="true"]').first();
  await field.click();
  await page.keyboard.type('Sechs von mir');
  await page.waitForTimeout(500);
  await networks.getByRole('button', { name: 'WhatsApp' }).click();
  await expect(networks.getByRole('button', { name: 'WhatsApp' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(field).toHaveText('Sechs von mir');
  await page.locator('.composer-send').click();
  await expect.poll(async () => (await texts()).at(-1)).toBe('Sechs von mir');
  expect((await texts()).length).toBe(6);
  await shot('people-switched');
  // A reply to a message of the other network goes over that network.
  const theirs = messages.filter({ hasText: 'Vier auf Signal' }).locator('.formatted-body');
  const spot = await theirs.boundingBox();
  if (!spot) throw new Error('Missing message');
  await theirs.dispatchEvent('contextmenu', {
    button: 2,
    clientX: spot.x + spot.width / 2,
    clientY: spot.y + spot.height / 2,
  });
  await expect(page.getByRole('menuitem', { name: 'Select' })).toHaveCount(0);
  // By keyboard: the quick reactions lie over the first entry of a mouse's menu this narrow.
  await page.getByRole('menuitem', { name: 'Reply', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(networks.getByRole('button', { name: 'Signal' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.locator('.chat-column').getByText('Vier auf Signal')).toHaveCount(2);
  // What went out over WhatsApp is not waiting here once more.
  await expect(field).toHaveText('');
  await shot('people-reply');

  // And apart again.
  await page.goto('/home');
  await expect(rows).toHaveCount(1, { timeout: COLD_BOOT_TIMEOUT });
  await rows.locator('a').first().dispatchEvent('contextmenu', { button: 2 });
  await page.getByRole('menuitem', { name: 'Joined chats …' }).click();
  await sheet.getByRole('button', { name: 'Take apart' }).click();
  await expect(rows).toHaveCount(2);
  // It went to WhatsApp, not to the chat it was begun in.
  await expect(rows.filter({ hasText: 'Sechs von mir' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Vier auf Signal' })).toHaveCount(1);
});
