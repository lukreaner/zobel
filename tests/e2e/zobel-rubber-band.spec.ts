import type { CDPSession, Page } from '@playwright/test';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The list of chats gives way at its ends like a rubber band (`src/lib/zobel/rubber-band.ts`),
 * where Sable's stops dead.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});
test.setTimeout(240_000);

const LIST = '.room-nav-content';
const SHOTS = process.env.ZOBEL_SHOTS;

/** How far the list is off its place, in pixels down the screen. */
function offPlace(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    const list = document.querySelector<HTMLElement>(selector);
    return Number.parseFloat(list?.style.translate.split(' ')[1] ?? '0');
  }, LIST);
}

async function drag(cdp: CDPSession, from: number, to: number): Promise<void> {
  const x = 206;
  const step = from < to ? 20 : -20;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
  for (let y = from + step; step > 0 ? y <= to : y >= to; y += step) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
}

test('the list of chats gives way when pulled past its start, and when it glides into it', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  for (let index = 0; index < 24; index += 1) {
    await me.createRoom({ name: `Band ${String(index).padStart(2, '0')} ${stamp}` });
  }
  await page.goto('/rooms');
  await expect(page.getByText(`Band 03 ${stamp}`)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  const scrolls = await page.evaluate((selector) => {
    const list = document.querySelector(selector);
    return list ? list.scrollHeight - list.clientHeight : 0;
  }, LIST);
  expect(scrolls).toBeGreaterThan(300);
  const cdp = await page.context().newCDPSession(page);

  // Pulled down at its start, it follows the finger by less than the finger moves.
  await drag(cdp, 300, 500);
  await expect.poll(() => offPlace(page)).toBeGreaterThan(30);
  expect(await offPlace(page)).toBeLessThan(150);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/rubber-band-start.png` });
  // Cut off where it would cover what is below it.
  expect(
    await page.evaluate(
      (selector) => document.querySelector<HTMLElement>(selector)?.style.clipPath,
      LIST
    )
  ).toMatch(/^inset\(/);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);
  expect(
    await page.evaluate(
      (selector) => document.querySelector<HTMLElement>(selector)?.style.clipPath,
      LIST
    )
  ).toBe('');

  // Some way down the list, a flick back to the start runs a little past it.
  await page.evaluate((selector) => {
    const list = document.querySelector(selector);
    if (list) list.scrollTop = 260;
  }, LIST);
  expect(await offPlace(page)).toBe(0);
  const watching = page.evaluate(
    (selector) =>
      new Promise<number>((resolve) => {
        const list = document.querySelector<HTMLElement>(selector);
        const started = performance.now();
        let furthest = 0;
        const look = (): void => {
          furthest = Math.max(
            furthest,
            Number.parseFloat(list?.style.translate.split(' ')[1] ?? '0')
          );
          if (performance.now() - started < 1500) requestAnimationFrame(look);
          else resolve(furthest);
        };
        requestAnimationFrame(look);
      }),
    LIST
  );
  await drag(cdp, 300, 620);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(await watching).toBeGreaterThan(2);
  await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);
  expect(await page.evaluate((selector) => document.querySelector(selector)?.scrollTop, LIST)).toBe(
    0
  );

  // At its end it gives way the other way.
  await page.evaluate((selector) => {
    const list = document.querySelector(selector);
    if (list) list.scrollTop = list.scrollHeight;
  }, LIST);
  await drag(cdp, 500, 300);
  await expect.poll(() => offPlace(page)).toBeLessThan(-30);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/rubber-band-end.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);
});
