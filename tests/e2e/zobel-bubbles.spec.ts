import { readFile } from 'node:fs/promises';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The messenger look's bubbles: a tail on the side of the one who wrote, and messages of emoji
 * alone and files with or without a bubble (Appearance → Look).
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
