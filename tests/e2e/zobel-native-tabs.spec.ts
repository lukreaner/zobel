import type { Page } from '@playwright/test';

import { nextFrames } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';

/**
 * Tabs whose pages are a scroll that snaps (Appearance → "Native animations",
 * `src/lib/zobel/motion/ScrollTabs.svelte`), here those of a chat's details.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});

/** A real finger, as the system hands it to the page. */
async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const point = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(...from) });
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    const x = from[0] + ((to[0] - from[0]) * step) / steps;
    const y = from[1] + ((to[1] - from[1]) * step) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x, y) });
    await nextFrames(page, 1);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** Which page the scroll shows, as a share of the way: 1 is the second page. */
function shown(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('.zobel-tabs-scroll');
    if (!scroller) return NaN;
    return Math.round((Math.abs(scroller.scrollLeft) / scroller.clientWidth) * 100) / 100;
  });
}

async function openDetails(
  page: Page,
  app: { openRooms(): Promise<void>; openRoomFromList(name: string): Promise<void> }
) {
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await app.openRooms();
  await app.openRoomFromList('General');
  await page
    .locator('.room-header')
    .getByRole('button', { name: /^General/ })
    .click();
  await expect(page.locator('.zobel-tabs-scroll')).toBeVisible();
}

test('a swipe across the pages goes to the next tab, carried by the browser', async ({
  page,
  app,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  await openDetails(page, app);
  const members = page.getByRole('tab', { name: 'Members', exact: true });
  await expect(members).toHaveAttribute('aria-selected', 'true');
  const start = await shown(page);
  const box = await page.locator('.zobel-tabs-scroll').boundingBox();
  if (!box) throw new Error('The pages are not laid out.');
  const y = box.y + Math.min(box.height / 2, 200);
  await drag(page, [box.x + box.width - 40, y], [box.x + 40, y + 5]);
  await expect.poll(() => shown(page)).toBe(start + 1);
  await expect(members).toHaveAttribute('aria-selected', 'false');
  // The mark under the tabs went along with the scroll.
  const selected = page.locator('.tab[aria-selected="true"]');
  const mark = await page.locator('.tab-highlight').boundingBox();
  const tab = await selected.boundingBox();
  expect(Math.abs((mark?.x ?? 0) - (tab?.x ?? 0))).toBeLessThan(2);
  expect(Math.abs((mark?.width ?? 0) - (tab?.width ?? 0))).toBeLessThan(2);
});

test('a cancelled touch during a switch keeps the selected tab in sync', async ({
  page,
  app,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  await openDetails(page, app);
  const threads = page.getByRole('tab', { name: 'Threads', exact: true });
  const start = await shown(page);
  await threads.click();
  const pages = page.locator('.zobel-tabs-scroll');
  await pages.evaluate((element) => {
    element.dispatchEvent(new TouchEvent('touchstart'));
    element.dispatchEvent(new TouchEvent('touchcancel'));
  });
  await expect(threads).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => shown(page)).toBe(start + 2);
  await expect(pages).toHaveCSS('scroll-snap-type', 'x mandatory');
});

test('a tab tapped glides its page in', async ({ page, app, installRoomCore }) => {
  await installRoomCore('ready');
  await openDetails(page, app);
  const start = await shown(page);
  await page.evaluate(() => {
    const places: number[] = [];
    (window as unknown as { places: number[] }).places = places;
    const sample = (): void => {
      const first = document.querySelector('.zobel-tab-page');
      if (first) places.push(Math.round(first.getBoundingClientRect().x));
      if (places.length < 120) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const threads = page.getByRole('tab', { name: 'Threads', exact: true });
  await threads.click();
  await expect(threads).toHaveAttribute('aria-selected', 'true');
  expect(await shown(page)).toBe(start + 2);
  const places = await page.evaluate(() => (window as unknown as { places: number[] }).places);
  const distinct = new Set(places.filter((x) => x > -2000 && x < 2000));
  expect(distinct.size).toBeGreaterThan(4);
});
