import { readFile } from 'node:fs/promises';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The messenger look: pictures without a bubble, a caption in a bubble of its own under the
 * picture, and Sable's "Reply preview" setting choosing how a reply shows what it answers.
 * With `ZOBEL_SHOTS=<directory>` it saves screenshots.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 390, height: 800 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

const CAPTION =
  'Ein langer Text unter dem Bild, der viel breiter wäre als das Bild selbst, wenn er nicht umbrechen würde, und noch ein wenig mehr.';

test('pictures stand without a bubble and replies follow the setting', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Bilder' });
  const image = await readFile('static/icons/logo-192x192.png');
  const url = await me.uploadMedia(new Uint8Array(image), 'image/png', 'logo.png');
  await me.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.image',
    body: CAPTION,
    filename: 'logo.png',
    url,
    info: { mimetype: 'image/png', w: 192, h: 192, size: image.byteLength },
  });
  const voice = await me.uploadMedia(new Uint8Array(image), 'audio/ogg', 'voice.ogg');
  await me.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.audio',
    body: 'Voice message',
    url: voice,
    info: { mimetype: 'audio/ogg', duration: 3000, size: image.byteLength },
    'org.matrix.msc1767.audio': { duration: 3000, waveform: [100, 400, 800, 300, 600, 200] },
    'org.matrix.msc3245.voice': {},
  });
  const original = await me.sendMessage(roomId, 'Worauf geantwortet wird');
  await me.sendMessage(roomId, 'Die Antwort', {
    'm.relates_to': { 'm.in_reply_to': { event_id: original } },
  });

  const long = await me.sendMessage(roomId, 'Kurz');
  await me.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `* ${CAPTION}`,
    'm.new_content': { msgtype: 'm.text', body: CAPTION },
    'm.relates_to': { rel_type: 'm.replace', event_id: long },
  });

  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const feed = page.getByRole('feed');

  // "(edited)" beside a long bubble of your own keeps its width and goes under the bubble.
  const edited = feed.locator('.message.own .has-edited .edited');
  await expect(edited).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  const editedBox = await edited.boundingBox();
  const editedBubble = await feed.locator('.message.own .has-edited .formatted-body').boundingBox();
  expect(editedBox && editedBox.height < 30).toBe(true);
  expect(editedBox && editedBubble && editedBox.y >= editedBubble.y + editedBubble.height - 1).toBe(
    true
  );
  const pictureMessage = feed.locator('.message').filter({ has: page.locator('.image') });
  await expect(pictureMessage.locator('img').first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  const bubble = pictureMessage.locator('.content-bubble');
  expect(await bubble.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)'
  );
  const caption = pictureMessage.locator('.captioned > :is(.body, .formatted-body)');
  await expect(caption).toHaveText(CAPTION);
  expect(await caption.evaluate((node) => getComputedStyle(node).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)'
  );
  // Its own bubble under the picture, on the same side, within the screen.
  const pictureBox = await pictureMessage.locator('.image').first().boundingBox();
  const captionBox = await caption.boundingBox();
  expect(pictureBox && captionBox && captionBox.y >= pictureBox.y + pictureBox.height).toBe(true);
  expect(
    pictureBox &&
      captionBox &&
      Math.abs(captionBox.x + captionBox.width - (pictureBox.x + pictureBox.width)) <= 2
  ).toBe(true);
  expect(captionBox && captionBox.x >= 0 && captionBox.x + captionBox.width <= 390).toBe(true);
  if (process.env.ZOBEL_SHOTS) {
    await pictureMessage.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/messenger-picture.png` });
  }

  // A voice message has no bubble around it either.
  const voiceMessage = feed.locator('.message').filter({ has: page.locator('.media-frame-audio') });
  await expect(voiceMessage.locator('.media-frame-audio')).toBeVisible();
  expect(
    await voiceMessage
      .locator('.content-bubble')
      .evaluate((node) => getComputedStyle(node).backgroundColor)
  ).toBe('rgba(0, 0, 0, 0)');

  // The messenger look shows a reply as a card ("Expanded").
  const reply = feed
    .locator('.message')
    .filter({ hasText: 'Die Antwort' })
    .locator('.reply-preview');
  await expect(reply).toHaveClass(/reply-expanded/);
  const cardBorder = await reply.evaluate((node) => getComputedStyle(node).borderInlineStartWidth);
  expect(cardBorder).toBe('3px');

  // "Compact" is a card in one line, "Connected" Sable's line.
  for (const [style, label] of [
    ['compact', 'Compact card'],
    ['connected', 'Connected line'],
  ] as const) {
    await page.goto('/settings/timeline');
    const option = page
      .getByRole('radiogroup', { name: 'Reply preview' })
      .getByRole('radio', { name: label });
    await option.click({ timeout: COLD_BOOT_TIMEOUT });
    await expect(option).toBeChecked();
    await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
    const shown = page
      .getByRole('feed')
      .locator('.message')
      .filter({ hasText: 'Die Antwort' })
      .locator('.reply-preview');
    await expect(shown).toHaveClass(new RegExp(`reply-${style}`), { timeout: COLD_BOOT_TIMEOUT });
    const border = await shown.evaluate((node) => getComputedStyle(node).borderInlineStartWidth);
    expect(border).toBe(style === 'compact' ? '3px' : '0px');
    if (style === 'compact') {
      const lines = await shown.evaluate((node) => {
        const box = node.querySelector('.reply-copy')?.getBoundingClientRect();
        return box ? box.height : 0;
      });
      expect(lines).toBeLessThan(30);
    }
    if (process.env.ZOBEL_SHOTS) {
      await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/messenger-reply-${style}.png` });
    }
  }
});
