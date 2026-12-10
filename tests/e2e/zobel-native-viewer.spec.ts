import type { Page } from '@playwright/test';

import { nextFrames } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { timelineItem } from './fixtures/timeline-items';

/**
 * The picture viewer's swipes carried by the browser as scrolls that snap (Appearance → "Native
 * animations", `src/lib/zobel/motion/scroll-viewer.svelte.ts`).
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 800 },
  contextOptions: { reducedMotion: 'no-preference' },
});

const MEDIA_LOADED = { timeout: 15_000 };

function picture(id: string, name: string) {
  return {
    ...timelineItem(id, name),
    content: {
      kind: 'image',
      filename: name,
      caption: null,
      html: null,
      source: 'mxc://example.test/history-image',
      mime: 'image/png',
      width: 800,
      height: 600,
      size: null,
      blurhash: null,
      spoiler: null,
    },
  };
}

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

/** Whether both scrolls show the middle page, the picture shown. */
function aligned(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const down = document.querySelector<HTMLElement>('.zobel-viewer-down');
    const across = down?.querySelector<HTMLElement>(':scope > .zobel-viewer-across');
    const current = across?.querySelector<HTMLElement>(':scope > .zobel-viewer-page.current');
    if (!down || !across || !current) return false;
    return (
      Math.abs(down.scrollTop - across.offsetTop) < 2 &&
      Math.abs(across.scrollLeft - current.offsetLeft) < 2
    );
  });
}

async function openMiddle(
  page: Page,
  app: { openRooms(): Promise<void>; openRoomFromList(name: string): Promise<void> },
  timeline: { expectRevealed(): Promise<void>; container: ReturnType<Page['locator']> },
  core: {
    subscription(): Promise<unknown>;
    setTimelineItemById(subscription: never, id: string, item: unknown): Promise<void>;
  }
) {
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await app.openRooms();
  await app.openRoomFromList('General');
  await timeline.expectRevealed();
  const subscription = (await core.subscription()) as never;
  for (const [id, name] of [
    ['general-17', 'eins.png'],
    ['general-18', 'zwei.png'],
    ['general-19', 'drei.png'],
  ]) {
    await core.setTimelineItemById(subscription, id, picture(id, name));
  }
  await timeline.container.getByRole('button', { name: 'Open zwei.png' }).click();
  const viewer = page.getByRole('dialog', { name: 'Media viewer' });
  await expect(viewer.locator('.zobel-viewer-page.current img')).toBeVisible(MEDIA_LOADED);
  await expect.poll(() => aligned(page)).toBe(true);
  return viewer;
}

test('a swipe across goes to the next picture, carried by the browser', async ({
  page,
  app,
  timeline,
  core,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  const viewer = await openMiddle(page, app, timeline, core);
  await expect(viewer.getByText(/^2 of 3/)).toBeVisible();
  // The pictures before and after wait beside this one.
  await expect(viewer.locator('.zobel-viewer-page')).toHaveCount(3);

  await drag(page, [330, 400], [40, 410]);
  await expect(viewer.getByText(/^3 of 3/)).toBeVisible();
  await expect.poll(() => aligned(page)).toBe(true);
  // The last picture has nothing after it.
  await expect(viewer.locator('.zobel-viewer-page')).toHaveCount(2);

  await drag(page, [40, 400], [330, 410]);
  await expect(viewer.getByText(/^2 of 3/)).toBeVisible();
  await expect.poll(() => aligned(page)).toBe(true);
});

test('a little swipe across stays on the picture', async ({
  page,
  app,
  timeline,
  core,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  const viewer = await openMiddle(page, app, timeline, core);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 200, y: 400 }],
  });
  for (let step = 1; step <= 5; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 200 - step * 12, y: 400 }],
    });
    await nextFrames(page, 2);
  }
  // Under the finger, the picture after already shows at the edge.
  await expect.poll(() => aligned(page)).toBe(false);
  await nextFrames(page, 20);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => aligned(page)).toBe(true);
  await expect(viewer.getByText(/^2 of 3/)).toBeVisible();
});

test('a swipe down closes the viewer, which fades with it', async ({
  page,
  app,
  timeline,
  core,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  const viewer = await openMiddle(page, app, timeline, core);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 200, y: 300 }],
  });
  for (let step = 1; step <= 10; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 200, y: 300 + step * 30 }],
    });
    await nextFrames(page, 1);
  }
  await nextFrames(page, 4);
  const opacity = await viewer.evaluate((node) => Number(getComputedStyle(node).opacity));
  expect(opacity).toBeLessThan(0.9);
  expect(opacity).toBeGreaterThan(0.2);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(viewer).toBeHidden();
});

test('a picture zoomed in holds the swipes still, for the viewer to move it', async ({
  page,
  app,
  timeline,
  core,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  const viewer = await openMiddle(page, app, timeline, core);
  const image = viewer.locator('.zobel-viewer-page.current img');
  const box = await image.boundingBox();
  if (!box) throw new Error('The picture is not laid out.');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await nextFrames(page, 3);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(viewer.locator('.zobel-viewer-down.held')).toHaveCount(1);
  await drag(page, [330, 400], [40, 410]);
  await expect(viewer.getByText(/^2 of 3/)).toBeVisible();
  expect(await aligned(page)).toBe(true);
});
