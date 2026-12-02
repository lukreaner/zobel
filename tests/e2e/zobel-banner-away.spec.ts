import { readFile } from 'node:fs/promises';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * A space's banner scrolls away with its list on a phone, the list's title staying at the top.
 * With `ZOBEL_SHOTS=<directory>` it saves screenshots.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 390, height: 640 },
  contextOptions: { reducedMotion: 'no-preference' },
});
test.setTimeout(240_000);

test('a space’s banner scrolls away with its list', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  const spaceId = await me.createRoom({ name: 'Banner Space', isSpace: true });
  for (let index = 1; index <= 14; index++) {
    const roomId = await me.createRoom({ name: `Raum ${String(index)}` });
    await me.addSpaceChild(spaceId, roomId);
  }
  const image = await readFile('static/icons/logo-512x512.png');
  const url = await me.uploadMedia(new Uint8Array(image), 'image/png', 'banner.png');
  await me.sendStateEvent(spaceId, 'page.codeberg.everypizza.room.banner', '', { url });

  await page.goto(`/space/${encodeURIComponent(spaceId)}`);
  const list = page.locator('.navigation-panel .room-nav-content');
  await expect(list.getByText('Raum 14')).toBeAttached({ timeout: COLD_BOOT_TIMEOUT });
  const top = page.locator('.navigation-panel .room-nav-top');
  const banner = top.locator('.room-banner');
  const title = top.locator('.room-nav-header');
  await expect(banner).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.locator('.navigation-panel .room-nav[data-zobel-banner-away]')).toHaveCount(1);
  const shots = process.env.ZOBEL_SHOTS;
  if (shots) await page.screenshot({ path: `${shots}/banner-0.png` });

  const bannerBefore = await banner.boundingBox();
  const titleBefore = await title.boundingBox();
  const listBox = await list.boundingBox();
  expect(bannerBefore && listBox && bannerBefore.y <= listBox.y + 1).toBe(true);
  // The first room starts below the banner, not under it.
  const first = list.locator('.room-row-wrap').first();
  const firstBox = await first.boundingBox();
  expect(bannerBefore && firstBox && firstBox.y >= bannerBefore.y + bannerBefore.height - 1).toBe(
    true
  );

  await list.evaluate((node) => {
    node.scrollTop = 60;
  });
  await expect
    .poll(async () => (await banner.boundingBox())?.y ?? 0)
    .toBeCloseTo((bannerBefore?.y ?? 0) - 60, 0);
  if (shots) await page.screenshot({ path: `${shots}/banner-60.png` });

  await list.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  // The banner has gone up as far as it goes; the title stays where it was, in the list's colours.
  await expect.poll(async () => (await title.boundingBox())?.y).toBeCloseTo(titleBefore?.y ?? 0, 0);
  const bannerAfter = await banner.boundingBox();
  expect(
    bannerAfter &&
      titleBefore &&
      bannerAfter.y + bannerAfter.height <= titleBefore.y + titleBefore.height + 1
  ).toBe(true);
  await expect
    .poll(() => title.evaluate((node) => getComputedStyle(node, '::before').opacity))
    .toBe('1');
  // The banner stays inside the list: nothing of it above the list's top.
  const navTop = (await page.locator('.navigation-panel .room-nav').boundingBox())?.y ?? 0;
  const clipped = await page
    .locator('.navigation-panel .room-nav')
    .evaluate((node) => getComputedStyle(node).overflow);
  expect(clipped).toBe('clip');
  expect(navTop).toBeGreaterThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/banner-end.png` });
});
