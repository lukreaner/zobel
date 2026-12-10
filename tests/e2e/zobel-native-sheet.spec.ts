import type { Page } from '@playwright/test';

import { nextFrames, quietFor, NEGATIVE_SETTLE_MS } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';

/**
 * A sheet from below carried by the browser as a scroll that snaps (Appearance → "Native
 * animations", `src/lib/zobel/motion/scroll-sheet.svelte.ts`).
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});

/** A real finger, as the system hands it to the page. */
async function drag(page: Page, x: number, fromY: number, toY: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: Math.round(y) }],
    });
  await touch('touchStart', fromY);
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    await touch('touchMove', fromY + ((toY - fromY) * step) / steps);
    await nextFrames(page, 1);
  }
  await touch('touchEnd', toY);
  await cdp.detach();
}

async function settings(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await page.goto('/settings/notifications');
}

async function openJumpSheet(page: Page) {
  if (!page.url().includes('/settings/')) await settings(page);
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  const sections = page.getByRole('dialog', { name: 'On this page: Notifications' });
  await expect(sections.getByRole('list')).toBeVisible();
  return sections;
}

/** How far the sheet's scroll is from showing the whole sheet: 0 up, 1 below the edge. */
function down(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('.dialog-content-native-sheet');
    if (!scroller) return NaN;
    const range = scroller.scrollHeight - scroller.clientHeight;
    return Math.round((1 - scroller.scrollTop / range) * 100) / 100;
  });
}

/** The sheet is up and has stopped gliding. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const card = document.querySelector('.zobel-sheet-card');
        return card !== null && card.getAnimations().length === 0;
      })
    )
    .toBe(true);
  await expect.poll(() => down(page)).toBe(0);
}

/** Where the sheet's top is drawn, frame by frame, while `during` runs. */
async function watchTop(page: Page, during: () => Promise<void>): Promise<number[]> {
  await page.evaluate(() => {
    const places: number[] = [];
    (window as unknown as { places: number[] }).places = places;
    const sample = (): void => {
      const card = document.querySelector('.zobel-sheet-card');
      if (card) places.push(Math.round(card.getBoundingClientRect().top));
      if (places.length < 400) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await during();
  return page.evaluate(() => (window as unknown as { places: number[] }).places);
}

test('the sheet is a scroll, rises from below and sits on the bottom edge', async ({
  page,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  await settings(page);
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const places = await watchTop(page, async () => {
    await openJumpSheet(page);
    await settled(page);
  });
  await expect(page.locator('.dialog-content-native-sheet .zobel-sheet-card')).toBeVisible();
  expect(await down(page)).toBe(0);
  const card = await page.locator('.zobel-sheet-card').boundingBox();
  expect(Math.round((card?.y ?? 0) + (card?.height ?? 0))).toBe(915);
  // It came from below, through places between.
  const rest = places.at(-1) ?? 0;
  expect(places.some((top) => top > rest + 50 && top < 915)).toBe(true);
});

test('pulled down, the browser carries the sheet and it closes', async ({
  page,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  const sheet = await openJumpSheet(page);
  await settled(page);
  const box = await sheet.getByRole('list').boundingBox();
  if (!box) throw new Error('The sheet list is not laid out.');
  await drag(page, box.x + box.width / 2, box.y + 40, box.y + 500);
  await expect(sheet).toBeHidden();
});

test('pulled a little, the sheet goes back up', async ({ page, installRoomCore }) => {
  await installRoomCore('ready');
  const sheet = await openJumpSheet(page);
  await settled(page);
  const box = await sheet.getByRole('list').boundingBox();
  if (!box) throw new Error('The sheet list is not laid out.');
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: box.y + 40 }],
  });
  for (let step = 1; step <= 6; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: box.y + 40 + step * 10 }],
    });
    await nextFrames(page, 2);
  }
  // Held still: a little down, under the finger.
  await expect.poll(() => down(page)).toBeGreaterThan(0);
  await quietFor(page, NEGATIVE_SETTLE_MS);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => down(page)).toBe(0);
  await expect(sheet).toBeVisible();
});

test('the grip and the page above close the sheet with a glide', async ({
  page,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  let sheet = await openJumpSheet(page);
  await settled(page);
  const places = await watchTop(page, async () => {
    await sheet.getByRole('button', { name: 'Close' }).first().click();
    await expect(sheet).toBeHidden();
  });
  expect(places.filter((top) => top > places[0] + 20 && top < 900).length).toBeGreaterThan(2);

  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'On this page: Notifications' });
  await expect(sheet.getByRole('list')).toBeVisible();
  await settled(page);
  await page.touchscreen.tap(200, 40);
  await expect(sheet).toBeHidden();
});

test('a choice in the sheet closes it, and it goes down', async ({ page, installRoomCore }) => {
  await installRoomCore('ready');
  const sheet = await openJumpSheet(page);
  await settled(page);
  const places = await watchTop(page, async () => {
    await sheet.getByRole('list').getByRole('button').nth(1).click();
    await expect(sheet).toBeHidden();
  });
  expect(places.filter((top) => top > places[0] + 20 && top < 900).length).toBeGreaterThan(2);
});

test('a list scrolled in the sheet scrolls back up first, then hands the pull on', async ({
  page,
  installRoomCore,
}) => {
  await page.setViewportSize({ width: 412, height: 420 });
  await installRoomCore('ready');
  const sheet = await openJumpSheet(page);
  await settled(page);
  const scrolled = await sheet.getByRole('list').evaluate((node) => {
    const body = node.closest<HTMLElement>('.sheet-body');
    if (!body || body.scrollHeight <= body.clientHeight + 1) return false;
    body.scrollTop = 200;
    return body.scrollTop > 0;
  });
  expect(scrolled).toBe(true);
  const box = await sheet.getByRole('list').boundingBox();
  if (!box) throw new Error('The sheet list is not laid out.');
  await drag(page, box.x + box.width / 2, 150, 250);
  await quietFor(page, NEGATIVE_SETTLE_MS);
  await expect(sheet).toBeVisible();
  expect(await down(page)).toBe(0);
});
