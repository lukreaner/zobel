import { readFile } from 'node:fs/promises';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The messenger look's bubbles: a tail on the side of the one who wrote, messages of emoji alone
 * and files with or without a bubble (Appearance → Look), and readers' faces at the bubble.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(180_000);

test('tails point to the writer; emoji and files can go without a bubble', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Blasen' });
  await me.sendMessage(roomId, 'Hallo du');
  const bytes = await readFile('static/icons/logo-192x192.png');
  const url = await me.uploadMedia(new Uint8Array(bytes), 'application/pdf', 'Rechnung.pdf');
  await me.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.file',
    body: 'Rechnung.pdf',
    url,
    info: { mimetype: 'application/pdf', size: bytes.byteLength },
  });
  await me.sendMessage(roomId, '👍');

  const choose = async (setting: string, option?: string): Promise<void> => {
    await page.goto('/settings/appearance');
    if (option) {
      const radio = page
        .getByRole('radiogroup', { name: setting })
        .getByRole('radio', { name: option });
      await radio.click({ timeout: COLD_BOOT_TIMEOUT });
      await expect(radio).toBeChecked();
    } else {
      const toggle = page.getByRole('switch', { name: setting, exact: true });
      await toggle.click({ timeout: COLD_BOOT_TIMEOUT });
      await expect(toggle).not.toBeChecked();
    }
  };
  const open = async (): Promise<void> => {
    await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
    await expect(page.locator('.message').filter({ hasText: 'Hallo du' })).toBeVisible({
      timeout: COLD_BOOT_TIMEOUT,
    });
  };

  await choose('Speech bubbles with a tail', 'On every message');
  await open();
  // Your own messages are on the right, and so is their tail.
  const text = page.locator('.message').filter({ hasText: 'Hallo du' }).locator('.formatted-body');
  const side = await text.evaluate((bubble) => {
    const tail = getComputedStyle(bubble, '::after');
    return { content: tail.content, right: tail.right, left: tail.left };
  });
  expect(side.content).toBe('""');
  // Out past the bubble's right edge, not its left.
  expect(Number.parseFloat(side.right)).toBeLessThan(0);
  expect(Number.parseFloat(side.left)).toBeGreaterThan(0);

  const emoji = page.locator('.jumbo .formatted-body').last();
  const file = page.locator('.content-bubble:has(.media-frame-file)').first();
  await expect(emoji).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(file).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  await choose('Bubbles behind emoji');
  await choose('Bubbles around files');
  await open();
  await expect(emoji).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(file).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  // Without a bubble there is no tail either.
  expect(await emoji.evaluate((bubble) => getComputedStyle(bubble, '::after').content)).toBe(
    'none'
  );
});

test('a file and its text each have a switch for their bubble', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Dateien' });
  const bytes = await readFile('static/icons/logo-192x192.png');
  const url = await me.uploadMedia(new Uint8Array(bytes), 'application/pdf', 'Rechnung.pdf');
  await me.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.file',
    body: 'Hier ist die Rechnung',
    filename: 'Rechnung.pdf',
    url,
    info: { mimetype: 'application/pdf', size: bytes.byteLength },
  });

  const toggle = async (setting: string): Promise<void> => {
    await page.goto('/settings/appearance');
    await page.getByRole('switch', { name: setting, exact: true }).click({
      timeout: COLD_BOOT_TIMEOUT,
    });
  };
  const message = page.locator('.message').filter({ hasText: 'Hier ist die Rechnung' });
  const bubble = message.locator('.content-bubble');
  const card = message.locator('.media-frame-file');
  const caption = message.locator('.captioned > .formatted-body');
  const open = async (): Promise<void> => {
    await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
    await expect(caption).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  };
  const clear = 'rgba(0, 0, 0, 0)';
  const ownText = async (): Promise<string> =>
    message.evaluate((row) => getComputedStyle(row).color);

  // Both on: one bubble holds the card and its text.
  await open();
  await expect(bubble).not.toHaveCSS('background-color', clear);

  // The file without a bubble, its text in one of its own.
  await toggle('Bubbles around files');
  await open();
  await expect(bubble).toHaveCSS('background-color', clear);
  await expect(card).toHaveCSS('background-color', clear);
  await expect(caption).not.toHaveCSS('background-color', clear);

  // Neither: the text stands plain, in the chat's colour, so it stays readable.
  await toggle("Bubbles around a file's text");
  await open();
  await expect(caption).toHaveCSS('background-color', clear);
  await expect(caption).toHaveCSS('color', await ownText());

  // The file in a bubble, its text plain beside it.
  await toggle('Bubbles around files');
  await open();
  await expect(bubble).toHaveCSS('background-color', clear);
  await expect(card).not.toHaveCSS('border-top-color', clear);
  await expect(card).not.toHaveCSS('border-top-width', '0px');
  await expect(caption).toHaveCSS('background-color', clear);
  await expect(caption).toHaveCSS('color', await ownText());
});

test('the faces of who has read a message sit at its bubble', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Gruppe' });
  const readers: MatrixAdmin[] = [];
  for (const name of ['mira', 'tom']) {
    const account = await registerUser(
      homeserver.baseUrl,
      `${name}-${String(Date.now())}`,
      LOGIN_PASSWORD
    );
    const reader = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
    await me.invite(roomId, reader.userId);
    await reader.join(roomId);
    readers.push(reader);
  }
  const [mira, tom] = readers as [MatrixAdmin, MatrixAdmin];
  const read = await mira.sendMessage(roomId, 'Super, dann bis später');
  await tom.request(
    'POST',
    `client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(read)}`,
    {}
  );
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const message = page.locator('.message').filter({ hasText: 'Super, dann bis später' });
  const faces = message.locator('.receipt-slot');
  await expect(faces).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  const bubble = await message.locator('.formatted-body').boundingBox();
  const stack = await faces.boundingBox();
  if (!bubble || !stack) throw new Error('no bubble or faces');
  // Under the bubble's end, not across the screen at the far edge.
  expect(Math.abs(stack.x + stack.width - (bubble.x + bubble.width))).toBeLessThan(24);
});
