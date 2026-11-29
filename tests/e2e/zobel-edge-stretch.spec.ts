import type { CDPSession, Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The list of chats at its ends. It keeps a pull to itself, so that the browser shows its own
 * effect there (Android's stretch, Apple's bounce), and where the browser has none
 * `src/lib/zobel/edge-stretch.ts` stretches it the way Android does. Sable's stops dead.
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

/** By how much of its height the list is stretched, and from which end. */
function stretch(page: Page): Promise<{ by: number; from: string; cut: string }> {
  return page.evaluate((selector) => {
    const list = document.querySelector<HTMLElement>(selector);
    const scale = Number.parseFloat(list?.style.scale.split(' ')[1] ?? '1');
    return {
      by: scale - 1,
      from: list?.style.transformOrigin ?? '',
      cut: list?.style.clipPath ?? '',
    };
  }, LIST);
}

async function drag(cdp: CDPSession, from: number, to: number, stride = 20): Promise<void> {
  const x = 206;
  const step = from < to ? stride : -stride;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
  for (let y = from + step; step > 0 ? y <= to : y >= to; y += step) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
}

async function lift(cdp: CDPSession): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Enough chats for the list to scroll, and the list of them on the screen. */
async function longList(page: Page, me: MatrixAdmin): Promise<void> {
  const stamp = String(Date.now());
  for (let index = 0; index < 44; index += 1) {
    await me.createRoom({ name: `Band ${String(index).padStart(2, '0')} ${stamp}` });
  }
  await page.goto('/rooms');
  // The chats come in one after the other; wait until there are enough of them to scroll.
  await expect
    .poll(
      () =>
        page.evaluate((selector) => {
          const list = document.querySelector(selector);
          return list ? list.scrollHeight - list.clientHeight : 0;
        }, LIST),
      { timeout: COLD_BOOT_TIMEOUT }
    )
    .toBeGreaterThan(700);
}

test('where the browser has no effect of its own, the list stretches as on Android', async ({
  page,
  freshLogin,
}) => {
  await longList(page, await freshLogin());
  const cdp = await page.context().newCDPSession(page);

  // Pulled down at its start, it is stretched from there, by a few percent at most.
  await drag(cdp, 300, 500);
  await expect.poll(async () => (await stretch(page)).by).toBeGreaterThan(0.01);
  const pulled = await stretch(page);
  expect(pulled.by).toBeLessThan(0.035);
  expect(pulled.from).toBe('center top');
  // Cut off where it would grow over what is below it.
  expect(pulled.cut).toMatch(/^inset\(0(px)? 0(px)? [\d.]+px/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/edge-stretch-start.png` });
  await lift(cdp);
  await expect.poll(() => stretch(page), { timeout: 5000 }).toEqual({ by: 0, from: '', cut: '' });

  // Further down the list than the finger moves, so that the list arrives at its start gliding:
  // a flick back to the start is taken up as a stretch. How far a flick carries depends on how
  // fast this machine sends the finger's moves, hence more than one try.
  await expect(async () => {
    await page.evaluate((selector) => {
      const list = document.querySelector(selector);
      if (list) list.scrollTop = 420;
    }, LIST);
    expect((await stretch(page)).by).toBe(0);
    const watching = page.evaluate(
      (selector) =>
        new Promise<{ most: number; before: number }>((resolve) => {
          const list = document.querySelector<HTMLElement>(selector);
          const started = performance.now();
          const before = list?.scrollTop ?? 0;
          let most = 1;
          const look = (): void => {
            most = Math.max(most, Number.parseFloat(list?.style.scale.split(' ')[1] ?? '1'));
            if (performance.now() - started < 2000) requestAnimationFrame(look);
            else resolve({ most: most - 1, before });
          };
          requestAnimationFrame(look);
        }),
      LIST
    );
    // In long strides, which makes it a flick: the finger is up before the list is at its start.
    await drag(cdp, 300, 620, 64);
    await lift(cdp);
    const seen = await watching;
    expect(seen.before).toBe(420);
    expect(seen.most).toBeGreaterThan(0.002);
  }).toPass({ timeout: 30_000 });
  await expect.poll(async () => (await stretch(page)).by, { timeout: 5000 }).toBe(0);
  expect(await page.evaluate((selector) => document.querySelector(selector)?.scrollTop, LIST)).toBe(
    0
  );

  // At its end it stretches from the other side.
  await page.evaluate((selector) => {
    const list = document.querySelector(selector);
    if (list) list.scrollTop = list.scrollHeight;
  }, LIST);
  await drag(cdp, 500, 300);
  await expect.poll(async () => (await stretch(page)).by).toBeGreaterThan(0.01);
  expect((await stretch(page)).from).toBe('center bottom');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/edge-stretch-end.png` });
  await lift(cdp);
  await expect.poll(async () => (await stretch(page)).by, { timeout: 5000 }).toBe(0);
});

test.describe('in a WebView that stretches lists itself', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/150.0.0.0 Mobile Safari/537.36',
  });

  test('the list leaves its ends to the browser', async ({ page, freshLogin }) => {
    await longList(page, await freshLogin());
    // What lets the browser show its effect on the list: the pull is not passed on to the page.
    expect(
      await page.evaluate((selector) => {
        const list = document.querySelector(selector);
        return list ? getComputedStyle(list).overscrollBehaviorY : '';
      }, LIST)
    ).toBe('contain');

    const cdp = await page.context().newCDPSession(page);
    await drag(cdp, 300, 500);
    expect(await stretch(page)).toEqual({ by: 0, from: '', cut: '' });
    await lift(cdp);
  });
});
