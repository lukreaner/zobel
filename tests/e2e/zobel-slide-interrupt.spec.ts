import type { CDPSession, Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Leaving a chat on a phone: the list slides in first and the app goes back once it has arrived
 * (`drawer-motion.ts`). Meanwhile the list answers taps, and a finger on the strip stops it.
 * Animations run at a quarter of their speed here, so the middle of the slide is easy to meet.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
  zobelDefaults: true,
});
test.setTimeout(180_000);

async function chat(me: MatrixAdmin, name: string): Promise<string> {
  const roomId = await me.createRoom({ name });
  for (let index = 0; index < 8; index += 1)
    await me.sendMessage(roomId, `${name} ${String(index)}`);
  return roomId;
}

const row = (page: Page, roomId: string) =>
  page.locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`).first();

async function touch(cdp: CDPSession, points: [number, number][], hold = 0): Promise<void> {
  const [[x, y], ...rest] = points;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  if (hold) await new Promise((resolve) => setTimeout(resolve, hold));
  for (const [mx, my] of rest) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: mx, y: my }],
    });
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const chatLeft = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector('.drawer-track > .content-panel')?.getBoundingClientRect().left ?? NaN
  );

async function setup(page: Page, freshLogin: () => Promise<MatrixAdmin>) {
  const me = await freshLogin();
  const first = await chat(me, 'Erster');
  const second = await chat(me, 'Zweiter');
  await page.goto('/home');
  await page
    .getByRole('button', { name: 'Done', exact: true })
    .click({ timeout: 10_000 })
    .catch(() => undefined);
  await row(page, first).click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText('Erster 0', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect.poll(() => chatLeft(page)).toBe(0);
  const chatUrl = page.url();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.25 });
  return { first, second, chatUrl, cdp };
}

/** Taps the back arrow and waits until the chat is on its way, but not there. */
async function leaveHalfway(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Back to rooms' }).first().click();
  await expect.poll(() => chatLeft(page), { intervals: [20] }).toBeGreaterThan(80);
  expect(await chatLeft(page)).toBeLessThan(380);
}

test('a chat tapped in the list on the way opens, and back leads to the list', async ({
  page,
  freshLogin,
}) => {
  const { second, cdp } = await setup(page, freshLogin);
  await leaveHalfway(page);
  // The list answers before it has arrived.
  await expect(page.locator('.drawer-track > .navigation-panel')).not.toHaveAttribute(
    'inert',
    /.*/
  );
  const box = await row(page, second).boundingBox();
  if (!box) throw new Error('no row');
  await touch(cdp, [[40, box.y + box.height / 2]]);
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(second).replaceAll('!', '\\!')), {
    timeout: 20_000,
  });
  await expect(page.getByText('Zweiter 0', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => chatLeft(page), { timeout: 20_000 }).toBe(0);
  await page.goBack();
  await expect(page.locator('.drawer-track.open')).toBeVisible({ timeout: 20_000 });
});

test('a finger on the strip stops it, and dragged back the chat stays', async ({
  page,
  freshLogin,
}) => {
  const { chatUrl, cdp } = await setup(page, freshLogin);
  await leaveHalfway(page);
  const stoppedAt = await chatLeft(page);
  // Down on the chat side of the strip: it stands still under the finger …
  const x = stoppedAt + 20;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 500 }] });
  const heldAt = await chatLeft(page);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(Math.abs((await chatLeft(page)) - heldAt)).toBeLessThan(4);
  // … and follows it back to the left edge.
  for (let step = 1; step <= 10; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x - step * 30, y: 500 }],
    });
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  expect(await chatLeft(page)).toBeLessThanOrEqual(Math.max(0, heldAt - 150));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => chatLeft(page), { timeout: 20_000 }).toBe(0);
  expect(page.url()).toBe(chatUrl);
  await expect(page.locator('.drawer-track')).not.toHaveClass(/open/);
  await expect(page.locator('.drawer-track > .navigation-panel')).toHaveAttribute('inert', /.*/);
  await expect(page.getByText('Erster 0', { exact: true })).toBeVisible();
});

test('a finger that only touches the strip lets it slide on to the list', async ({
  page,
  freshLogin,
}) => {
  const { cdp } = await setup(page, freshLogin);
  await leaveHalfway(page);
  const stoppedAt = await chatLeft(page);
  await touch(cdp, [[stoppedAt + 20, 500]], 120);
  await expect(page.locator('.drawer-track.open')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => chatLeft(page), { timeout: 20_000 }).toBeGreaterThan(400);
  await expect(page.locator('.drawer-track > .navigation-panel')).not.toHaveAttribute(
    'inert',
    /.*/
  );
});
