import type { Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import type { FakeCoreDriver } from './pages/FakeCoreDriver';
import { timelineItem } from './fixtures/timeline-items';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The swipe between list and chat carried by the browser as a scroll (Appearance → "Native
 * animations", experimental, `src/lib/zobel/motion/scroll-drawer.svelte.ts`).
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});
test.setTimeout(240_000);

async function chat(me: MatrixAdmin, name: string): Promise<string> {
  const roomId = await me.createRoom({ name: `${name} ${String(Date.now())}` });
  for (let index = 0; index < 30; index += 1) {
    await me.sendMessage(roomId, `${name} ${String(index)}`);
  }
  return roomId;
}

function row(page: Page, roomId: string) {
  return page.locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`).first();
}

/** Where the strip stands: 0 on the list, 1 on the chat. */
function shown(page: Page): Promise<number> {
  return page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('.drawer-viewport');
    return viewport ? Math.round((viewport.scrollLeft / viewport.clientWidth) * 100) / 100 : NaN;
  });
}

/** A real finger, as the system hands it to the page. */
async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  stepMs = 0
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const point = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(...from) });
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    const x = from[0] + ((to[0] - from[0]) * step) / steps;
    const y = from[1] + ((to[1] - from[1]) * step) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x, y) });
    if (stepMs > 0) await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function openChat(page: Page, me: MatrixAdmin): Promise<string> {
  const roomId = await chat(me, 'Wisch');
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await page.goto('/rooms');
  await row(page, roomId).tap({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText('Wisch 29', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect.poll(() => shown(page)).toBe(1);
  return roomId;
}

const drawer = (page: Page) => page.locator('#drawer-toggle');

test('a swipe across the chat scrolls to the list, and the app follows', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await openChat(page, me);
  await expect(page.locator('html')).toHaveAttribute('data-zobel-scroll-swipe', 'on');
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');
  // The list waits behind the chat, shaded, as with Zobel's own slide.
  const behind = await page.evaluate(() => {
    const list = document.querySelector('.drawer-track > .navigation-panel');
    return list ? list.getBoundingClientRect().left : NaN;
  });
  expect(behind).toBeCloseTo(-412 * 0.3, -1);

  await drag(page, [60, 500], [380, 505]);
  await expect.poll(() => shown(page)).toBe(0);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, roomId)).toBeVisible();

  // A tap on the chat scrolls back to it.
  await row(page, roomId).tap();
  await expect.poll(() => shown(page)).toBe(1);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');

  // A short, slow drag that is let go of near the chat snaps back to it, and the app stays.
  await drag(page, [60, 500], [120, 500], 40);
  await expect.poll(() => shown(page)).toBe(1);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');

  // Going back by the browser's back scrolls to the list as well.
  await page.goBack();
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shown(page)).toBe(0);
});

test('a chat still scrolls up and down, and the strip stays where it is', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  await openChat(page, me);
  const feed = page.getByRole('feed');
  const before = await feed.evaluate((element) => element.scrollTop);
  await drag(page, [200, 400], [205, 800]);
  await expect.poll(() => feed.evaluate((element) => element.scrollTop)).toBeLessThan(before);
  expect(await shown(page)).toBe(1);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');
});

test('the back arrow and the system back gesture scroll to the list', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await openChat(page, me);

  await page.locator('.room-header .back-button').first().tap();
  await expect.poll(() => shown(page)).toBe(0);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');

  await row(page, roomId).tap();
  await expect.poll(() => shown(page)).toBe(1);

  // What `ZobelBackGesture.kt` tells the page of Android's back gesture.
  await page.evaluate(() => {
    const gesture = (
      window as unknown as {
        __zobelBack: { start: (...at: number[]) => void; move: (...at: number[]) => void };
      }
    ).__zobelBack;
    gesture.start(0, 4, 400, 0);
    for (let x = 20; x <= 164; x += 16) gesture.move(0, x, 400, 0.3);
  });
  // The strip follows the gesture.
  const followed = await shown(page);
  expect(followed).toBeGreaterThan(0.5);
  expect(followed).toBeLessThan(0.75);
  await page.evaluate(() => {
    const gesture = (window as unknown as { __zobelBack: { end: (back: () => void) => boolean } })
      .__zobelBack;
    gesture.end(() => {
      history.back();
    });
  });
  await expect.poll(() => shown(page)).toBe(0);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');
  // Snapping is back once the gesture is over.
  expect(
    await page.evaluate(
      () => document.querySelector<HTMLElement>('.drawer-viewport')?.style.scrollSnapType
    )
  ).toBe('');
});

test('a confirmed back survives a keyboard resize and a second touch', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  await openChat(page, me);
  await page.evaluate(() => {
    const gesture = (
      window as unknown as {
        __zobelBack: {
          start: (...at: number[]) => void;
          move: (...at: number[]) => void;
          end: (back: () => void) => boolean;
        };
      }
    ).__zobelBack;
    gesture.start(0, 4, 400, 0);
    gesture.move(0, 160, 400, 0.3);
    window.dispatchEvent(new Event('resize'));
    gesture.end(() => {
      history.back();
    });
    const strip = document.querySelector('.drawer-viewport');
    strip?.dispatchEvent(new TouchEvent('touchstart'));
    strip?.dispatchEvent(new TouchEvent('touchend'));
  });
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shown(page)).toBe(0);
  await expect(page.locator('.drawer-viewport')).toHaveCSS('scroll-snap-type', 'x mandatory');
});

test('off by default: Sable’s strip moves as it always did', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  const roomId = await chat(me, 'Aus');
  await page.goto('/rooms');
  await row(page, roomId).tap({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText('Aus 29', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect(page.locator('html')).not.toHaveAttribute('data-zobel-scroll-swipe', /.*/);
  expect(await shown(page)).toBe(0);
});

test('a thread from the list goes back to it with its chat, by a swipe', async ({
  page,
  installRoomCore,
}) => {
  await installRoomCore('thread_discovery');
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await page.goto('/space/!alpha%3Aexample.test');
  const sidebarThread = page
    .locator('.navigation-panel')
    .getByRole('treeitem', { name: /Release follow-up/ });
  const panel = page.getByRole('region', { name: 'Thread', exact: true });
  await expect(sidebarThread).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await sidebarThread.click();
  await expect(panel).toBeVisible();
  await expect.poll(() => shown(page)).toBe(1);

  await drag(page, [60, 450], [380, 455]);
  await expect.poll(() => shown(page)).toBe(0);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(panel).toBeHidden();
});

test('the setting is marked as experimental', async ({ page, freshLogin }) => {
  await freshLogin();
  await page.goto('/settings/appearance');
  const row = page.locator('.setting-row').filter({
    hasText: 'Native animations',
  });
  await expect(row).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(row.locator('.status-badge')).toHaveText('Experimental');
  await row.scrollIntoViewIfNeeded();
  if (process.env.ZOBEL_SHOTS) {
    await row.screenshot({ path: `${process.env.ZOBEL_SHOTS}/scroll-swipe-setting.png` });
  }
});

/**
 * Where the chat is drawn, frame by frame from now on, as fractions of a page from the left: the
 * glide moves the drawing, not the scroll, which goes to its goal at once.
 */
async function watchPlaces(page: Page): Promise<() => Promise<{ places: number[]; ms: number }>> {
  await page.evaluate(() => {
    const chat = document.querySelector('.drawer-track > .content-panel');
    const record = window as unknown as {
      zobelPlaces: number[];
      zobelStart: number;
      zobelEnd: number;
      zobelWatching: boolean;
    };
    record.zobelPlaces = [];
    record.zobelStart = performance.now();
    record.zobelEnd = record.zobelStart;
    record.zobelWatching = true;
    let last = NaN;
    const frame = (): void => {
      if (!record.zobelWatching || !chat) return;
      const place = Math.round((chat.getBoundingClientRect().left / window.innerWidth) * 100) / 100;
      if (place !== last) {
        record.zobelPlaces.push(place);
        record.zobelEnd = performance.now();
        last = place;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  return () =>
    page.evaluate(() => {
      const record = window as unknown as {
        zobelPlaces: number[];
        zobelStart: number;
        zobelEnd: number;
        zobelWatching: boolean;
      };
      return { places: record.zobelPlaces, ms: record.zobelEnd - record.zobelStart };
    });
}

test('a chat comes in on the spring, and the back gesture glides out quickly', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await openChat(page, me);
  await page.goBack();
  await expect.poll(() => shown(page)).toBe(0);

  // A chat tapped in the list grows out of its row (`zobel-one-object.spec.ts`), and is up once
  // that has played, in the compositor.
  await row(page, roomId).tap();
  await expect.poll(() => shown(page)).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.timeline === document.timeline)
            .length
      )
    )
    .toBe(0);

  // The back gesture, let go of, goes on to the list at twice the spring's pace.
  await page.evaluate(() => {
    const gesture = (
      window as unknown as {
        __zobelBack: { start: (...at: number[]) => void; move: (...at: number[]) => void };
      }
    ).__zobelBack;
    gesture.start(0, 4, 400, 0);
    for (let x = 20; x <= 164; x += 16) gesture.move(0, x, 400, 0.3);
  });
  const places = await watchPlaces(page);
  await page.evaluate(() => {
    const gesture = (window as unknown as { __zobelBack: { end: (back: () => void) => boolean } })
      .__zobelBack;
    gesture.end(() => {
      history.back();
    });
  });
  await expect.poll(() => shown(page)).toBe(0);
  await expect.poll(async () => (await places()).places.at(-1)).toBe(1);
  const left = await places();
  expect(left.ms).toBeLessThan(350);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'true');
});

test('turning the phone keeps the chat open', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  const roomId = await openChat(page, me);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');

  // To landscape: the scroll still stood at the portrait width, the browser snapped it to the
  // list, and that was taken for a swipe back to the list.
  await page.setViewportSize({ width: 915, height: 412 });
  await expect.poll(() => shown(page)).toBe(1);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(
    new RegExp(encodeURIComponent(roomId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  );

  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(() => shown(page)).toBe(1);
  await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');
});

test.describe('a thread over its chat', () => {
  async function openThread(
    page: Page,
    app: { openRooms: () => Promise<void> },
    core: FakeCoreDriver
  ) {
    await page.addInitScript(() => {
      const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
      localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
    });
    await app.openRooms();
    await page.locator('a.room-row[href="/rooms/!room%3Aexample.test"]').click();
    await expect(page.locator('.timeline-viewport:not(.initial)')).toBeVisible();
    const subscription = await core.subscription();
    await core.emitTimelineDiff(subscription, [
      {
        op: 'reset',
        values: [
          {
            ...timelineItem('thread-root', 'Root message'),
            thread_summary: {
              num_replies: 3,
              latest_body: 'a reply',
              latest_sender: '@bob:example.test',
              latest_emotes: [],
            },
          },
        ],
      },
    ]);
    await page.locator('.thread-summary').first().click();
    const panel = page.getByRole('region', { name: 'Thread', exact: true });
    await expect(panel).toBeVisible();
    return panel;
  }

  function threadShown(page: Page): Promise<number> {
    return page.evaluate(() => {
      const room = document.querySelector<HTMLElement>('.room-view[data-zobel-pages]');
      return room ? Math.round((room.scrollLeft / room.clientWidth) * 100) / 100 : NaN;
    });
  }

  test('is a page of a scroll: a swipe goes back to the chat, and the thread closes', async ({
    page,
    app,
    core,
    installRoomCore,
  }) => {
    await installRoomCore('ready');
    const panel = await openThread(page, app, core);
    await expect.poll(() => threadShown(page)).toBe(1);

    await drag(page, [60, 500], [380, 505]);
    await expect(panel).toBeHidden();
    await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/\/rooms\/!room%3Aexample\.test$/);
  });

  test('the back arrow and the back gesture glide back to the chat first', async ({
    page,
    app,
    core,
    installRoomCore,
  }) => {
    await installRoomCore('ready');
    let panel = await openThread(page, app, core);
    await expect.poll(() => threadShown(page)).toBe(1);
    await panel.getByRole('button', { name: 'Back to conversation' }).click();
    await expect(panel).toBeHidden();
    await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');

    await page.locator('.thread-summary').first().click();
    panel = page.getByRole('region', { name: 'Thread', exact: true });
    await expect(panel).toBeVisible();
    await expect.poll(() => threadShown(page)).toBe(1);
    await page.evaluate(() => {
      const gesture = (
        window as unknown as {
          __zobelBack: { start: (...at: number[]) => void; move: (...at: number[]) => void };
        }
      ).__zobelBack;
      gesture.start(0, 4, 400, 0);
      for (let x = 20; x <= 164; x += 16) gesture.move(0, x, 400, 0.3);
    });
    const followed = await threadShown(page);
    expect(followed).toBeGreaterThan(0.5);
    expect(followed).toBeLessThan(0.75);
    await page.evaluate(() => {
      const gesture = (window as unknown as { __zobelBack: { end: (back: () => void) => boolean } })
        .__zobelBack;
      gesture.end(() => {
        history.back();
      });
    });
    await expect(panel).toBeHidden();
    await expect(drawer(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/\/rooms\/!room%3Aexample\.test$/);
  });
});

test.describe('a page of the settings over their list', () => {
  function pageShown(page: Page): Promise<number> {
    return page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>('.settings-shell[data-zobel-pages]');
      return shell ? Math.round((shell.scrollLeft / shell.clientWidth) * 100) / 100 : NaN;
    });
  }

  async function openPage(page: Page): Promise<void> {
    await page.addInitScript(() => {
      const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
      localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
    });
    await page.goto('/settings');
    await expect(page.locator('.settings-nav-list')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    await page
      .locator('.settings-nav-item')
      .filter({ hasText: 'Timeline' })
      .first()
      .dispatchEvent('click');
    await expect(page.locator('.settings-content')).toBeVisible();
    await expect.poll(() => pageShown(page)).toBe(1);
  }

  test('a swipe goes back to the list, which kept its place', async ({ page, freshLogin }) => {
    await freshLogin();
    await openPage(page);
    // The list stays beside the page, to be scrolled back to.
    await expect(page.locator('.settings-nav-paged')).toBeAttached();

    await drag(page, [60, 500], [380, 505]);
    await expect(page.locator('.settings-content')).toBeHidden();
    await expect(page.locator('.settings-nav-list')).toBeVisible();
  });

  test('the back arrow glides back to the list first', async ({ page, freshLogin }) => {
    await freshLogin();
    await openPage(page);
    const places = await watchPlaces(page);
    await page.locator('.settings-content .section-bar button').first().click();
    await expect(page.locator('.settings-content')).toBeHidden();
    // It slid away, drawn at places between, rather than vanishing at once.
    const left = await places();
    expect(left.places.length).toBeGreaterThan(0);
  });
});
