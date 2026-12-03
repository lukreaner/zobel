import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/** In the floating list menu, holding a space and dragging it changes the order of the spaces. */
test.use({
  storageState: SIGNED_OUT,
  zobelDefaults: true,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 800 },
});
test.setTimeout(180_000);

test('a space held and dragged in the floating menu moves there', async ({ page, spacesLogin }) => {
  await spacesLogin();
  await page.goto('/rooms');
  await page
    .getByRole('button', { name: 'Done', exact: true })
    .click({ timeout: 10_000 })
    .catch(() => undefined);
  const floating = page.locator('.zobel-section-switcher.floating');
  await expect(floating).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  const spaces = page.locator('.zobel-section-item:has([data-zobel-reorder]) .zobel-section-label');
  const order = () => spaces.evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));
  await floating.click();
  await expect(spaces).toHaveCount(3, { timeout: COLD_BOOT_TIMEOUT });
  const before = await order();

  // Hold the last space, then drag it above the first.
  const last = page.locator('.zobel-section-item:has([data-zobel-reorder])').last();
  const first = page.locator('.zobel-section-item:has([data-zobel-reorder])').first();
  const from = await last.boundingBox();
  const to = await first.boundingBox();
  if (!from || !to) throw new Error('No boxes');
  const cdp = await page.context().newCDPSession(page);
  const x = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endY = to.y + 4;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: startY }],
  });
  await page.waitForFunction(
    () => document.querySelector('.menu-item[data-zobel-lifted]') !== null
  );
  for (let step = 1; step <= 10; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: startY + ((endY - startY) * step) / 10 }],
    });
  }
  await page.screenshot({ path: test.info().outputPath('dragging.png') });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  const moved = [before[2], before[0], before[1]];
  await expect.poll(order).toEqual(moved);
  // Still the room list: the drag chose nothing.
  await expect(page).toHaveURL(/\/rooms$/);

  // Kept: closed and opened again, and after a reload.
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(floating).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await floating.click();
  await expect.poll(order, { timeout: 20_000 }).toEqual(moved);
});
