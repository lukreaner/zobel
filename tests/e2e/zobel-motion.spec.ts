import type { Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { quietFor } from './fixtures/settle';
import { timelineItem } from './fixtures/timeline-items';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Zobel's motion on a phone (Appearance → "Motion and touch feedback like an app"): what
 * `src/lib/zobel/motion.css` and the modules beside it change about Sable's animations. They
 * reach into Sable's components by class name, so this is the test to run after a merge from
 * Sable has touched the mobile drawer, the dialogs or the room list.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});
test.setTimeout(240_000);

/** A chat with a dozen messages. The tests look for an early one: on a busy machine the newest
    can take long to reach the app. */
async function chat(me: MatrixAdmin, name: string): Promise<string> {
  const roomId = await me.createRoom({ name: `${name} ${String(Date.now())}` });
  for (let index = 0; index < 12; index += 1) {
    await me.sendMessage(roomId, `${name} ${String(index)}`);
  }
  return roomId;
}

function row(page: Page, roomId: string) {
  return page.locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`).first();
}

/** How far the list has been moved aside, in pixels. */
function listOffset(page: Page): Promise<number> {
  return page.evaluate(() => {
    const list = document.querySelector('.drawer-track > .navigation-panel');
    return list ? new DOMMatrix(getComputedStyle(list).transform).m41 : NaN;
  });
}

type BackCall = 'start' | 'move' | 'cancel';

/** What `ZobelBackGesture.kt` tells the page of a back gesture: the edge, the place, how far. */
function backGesture(page: Page, call: BackCall, at: number[]): Promise<void> {
  return page.evaluate(
    ([name, places]) => {
      const gesture = (
        window as unknown as { __zobelBack: Record<BackCall, (...at: number[]) => void> }
      ).__zobelBack;
      gesture[name](...places);
    },
    [call, at] as const
  );
}

async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running')
  );
}

test('a chat slides over the list, and arrives with something in it', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const first = await chat(me, 'Erster');
  const second = await chat(me, 'Zweiter');
  await page.goto('/rooms');
  await expect(row(page, first)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.locator('html')).toHaveAttribute('data-zobel-motion', 'on');

  // Opened once, so the second chat below is a change of chat with the route's code loaded.
  await row(page, first).tap();
  await expect(page.getByText('Erster 3', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);
  expect(await listOffset(page)).toBeCloseTo(412 * 0.7, 0);
  await page.goBack();
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  await settled(page);
  expect(await listOffset(page)).toBe(0);
  // Back on the list no chat stays marked: the row that was open has faded to nothing.
  const mark = await row(page, first).evaluate((node) => ({
    background: getComputedStyle(node).backgroundColor,
    lit: getComputedStyle(node, '::after').opacity,
    current: node.getAttribute('aria-current'),
  }));
  expect(mark).toEqual({ background: 'rgba(0, 0, 0, 0)', lit: '0', current: 'page' });

  // What the page holds at the moment the slide to the second chat starts.
  await page.evaluate(() => {
    const track = document.querySelector('.drawer-track');
    const record = window as unknown as { zobelSlide?: { filled: boolean; pressed: boolean } };
    track?.addEventListener(
      'transitionrun',
      (event) => {
        if (event.target !== track) return;
        record.zobelSlide ??= {
          filled: document.querySelector('#main-content > *') !== null,
          pressed: document.querySelector('.room-row[data-zobel-pressed]') !== null,
        };
      },
      { capture: true }
    );
  });
  await row(page, second).tap();
  await expect(page.getByText('Zweiter 3', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  const slide = await page.evaluate(
    () => (window as unknown as { zobelSlide?: { filled: boolean; pressed: boolean } }).zobelSlide
  );
  expect(slide).toEqual({ filled: true, pressed: true });
});

test('going from a tab back to the chats does not slide the last chat away', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await chat(me, 'Tabs');
  await page.goto('/rooms');
  await row(page, roomId).tap({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText('Tabs 3', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);
  // Back at the list, with the chat still behind it.
  await page.goBack();
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  await settled(page);

  await page.locator('.navigation-panel .mobile-tools a.mobile-tool').last().tap();
  await expect(page).toHaveURL(/\/profile$/);
  await settled(page);

  await page.evaluate(() => {
    const track = document.querySelector('.drawer-track');
    const record = window as unknown as { zobelSlides: number };
    record.zobelSlides = 0;
    track?.addEventListener('transitionrun', (event) => {
      if (event.target === track) record.zobelSlides += 1;
    });
  });
  await page.locator('.content-panel .mobile-tools a.mobile-tool').first().tap();
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.zobelJump === undefined))
    .toBe(true);
  expect(
    await page.evaluate(() => (window as unknown as { zobelSlides: number }).zobelSlides)
  ).toBe(0);
});

test('a drag tells the stylesheet how far it is and how to finish', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await chat(me, 'Wischen');
  await page.goto('/rooms');
  await row(page, roomId).tap({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText('Wischen 3', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);

  const cdp = await page.context().newCDPSession(page);
  const y = 400;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 40, y }] });
  for (let x = 52; x <= 244; x += 12) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  // A frame later, so the last move has reached the page.
  const held = await page.evaluate(
    () =>
      new Promise<{ progress: number; list: number }>((resolve) => {
        requestAnimationFrame(() => {
          const list = document.querySelector<HTMLElement>('.drawer-track > .navigation-panel');
          resolve({
            progress: Number(list?.style.getPropertyValue('--zobel-drawer-progress')),
            list: list ? new DOMMatrix(getComputedStyle(list).transform).m41 : NaN,
          });
        });
      })
  );
  // Half the way back to the list: 204 of 412 pixels.
  expect(held.progress).toBeGreaterThan(0.4);
  expect(held.progress).toBeLessThan(0.6);
  // The list follows the finger at its own, smaller pace.
  expect(held.list).toBeCloseTo(412 * 0.7 * held.progress, 0);

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const finish = await page.evaluate(() => {
    const track = document.querySelector<HTMLElement>('.drawer-track');
    return { transition: track?.style.transition, open: track?.classList.contains('open') };
  });
  // The strip slides on to the list on its own, as a spring sampled from where the finger let
  // go, and the app opens the list only once it has arrived (drawer-motion.ts).
  expect(finish.transition).toMatch(/^transform \d+ms linear\(/);
  expect(finish.open).toBe(false);
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  // Then Sable has the strip back: no drag, no offset of Zobel's.
  await expect(page.locator('.drawer-track')).not.toHaveClass(/dragging/);
  await expect(page.locator('.drawer-track')).not.toHaveAttribute('style', /transform/);
});

test('a menu opens where it was asked for, and Sable’s motion is one switch away', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await chat(me, 'Menü');
  await page.goto('/rooms');
  await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  const options = page.getByRole('button', { name: 'List options' });
  await options.tap();
  const menu = page.locator('.menu-surface.menu-floats');
  await expect(menu).toBeVisible();
  await expect(page.locator('.dialog-content-sheet')).toHaveCount(0);
  // It hangs below the button that opened it, not at the bottom edge.
  const button = await options.boundingBox();
  const surface = await menu.boundingBox();
  expect(surface?.y ?? 999).toBeLessThan((button?.y ?? 0) + (button?.height ?? 0) + 24);
  // A tap beside it closes it and does nothing else: the chat under the finger stays shut.
  const target = await row(page, roomId).boundingBox();
  await page.touchscreen.tap((target?.x ?? 0) + 40, (target?.y ?? 0) + 10);
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/rooms');

  await page.goto('/settings/appearance');
  const motion = page.getByRole('switch', { name: 'Motion and touch feedback like an app' });
  await motion.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.locator('html')).toHaveAttribute('data-zobel-motion', 'off');

  await page.goto('/rooms');
  await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await page.getByRole('button', { name: 'List options' }).tap();
  const sheet = page.locator('.dialog-content-sheet');
  await expect(sheet).toBeVisible();
  // Sable's own animation, whose name Svelte prefixes.
  expect(await sheet.evaluate((node) => getComputedStyle(node).animationName)).toMatch(/sheet-in$/);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await row(page, roomId).tap();
  await expect(page.getByText('Menü 3', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);
  expect(await listOffset(page)).toBe(0);
});

test.describe('on a short phone screen', () => {
  test.use({ viewport: { width: 412, height: 560 } });

  test('a chat’s menu stays clear of the status bar and the navigation bar', async ({
    page,
    freshLogin,
  }) => {
    const me = await freshLogin();
    const roomId = await chat(me, 'Oben');
    await page.goto('/rooms');
    await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    // The bars as Android's edge-to-edge plugin hands them to the page.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-area-inset-top', '48px');
      document.documentElement.style.setProperty('--safe-area-inset-bottom', '32px');
    });
    await settled(page);

    const box = await row(page, roomId).boundingBox();
    if (!box) throw new Error('the chat is not on screen');
    const cdp = await page.context().newCDPSession(page);
    const point = { x: Math.round(box.x + 60), y: Math.round(box.y + box.height / 2) };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    const menu = page.locator('.menu-surface.menu-floats');
    await expect(menu).toBeVisible({ timeout: 10_000 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settled(page);

    // Taller than the room on either side of the chat, the menu is pushed to an edge of the
    // screen: there it stops short of the bars, so each of its rows can be tapped.
    const surface = await menu.boundingBox();
    if (!surface) throw new Error('the menu is not on screen');
    expect(surface.y).toBeGreaterThanOrEqual(48 + 8 - 0.5);
    expect(surface.y + surface.height).toBeLessThanOrEqual(560 - 32 - 8 + 0.5);
    await menu.getByRole('menuitem').first().tap();
  });
});

/** Opens a chat in the look with bubbles, which the menu of a message needs. */
async function bubbleChat(page: Page, me: MatrixAdmin, name: string): Promise<void> {
  const roomId = await chat(me, name);
  await page.goto('/settings/appearance');
  const look = page.getByRole('radiogroup', { name: 'Look' }).getByRole('radio', {
    name: 'Messenger',
  });
  await look.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(look).toBeChecked();
  await page.goto('/rooms');
  await row(page, roomId).tap({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText(`${name} 3`, { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);
}

test('a long press lights the message and grows its menu out of it', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  await bubbleChat(page, me, 'Druck');
  const bubble = page.getByText('Druck 3', { exact: true });
  // A chat that has just opened may still be settling at its newest end, and a finger that
  // stops a moving list is not a press.
  await quietFor(page, 1500);
  const box = await bubble.boundingBox();
  if (!box) throw new Error('the message is not on screen');

  const cdp = await page.context().newCDPSession(page);
  const point = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  const focus = page.locator('.zobel-focus.placed');
  await expect(focus).toBeVisible({ timeout: 10_000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('.dialog-content-sheet')).toHaveCount(0);

  // The menu shows its rows and hangs right below the message, which is not covered.
  const menu = focus.locator('.zobel-focus-menu');
  await expect(menu.getByRole('menuitem').first()).toBeVisible();
  await settled(page);
  const placed = await page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const menuRect = rect('.zobel-focus-menu');
    const hole = rect('.zobel-focus-hole');
    const strip = rect('.zobel-focus-strip');
    return {
      menuTop: menuRect?.top ?? 0,
      menuHeight: menuRect?.height ?? 0,
      menuBottom: menuRect?.bottom ?? 0,
      holeTop: hole?.top ?? 0,
      holeBottom: hole?.bottom ?? 0,
      stripBottom: strip?.bottom ?? 0,
      height: window.innerHeight,
    };
  });
  expect(placed.menuHeight).toBeGreaterThan(120);
  expect(placed.menuBottom).toBeLessThanOrEqual(placed.height);
  expect(placed.menuTop).toBeGreaterThanOrEqual(placed.holeBottom);
  expect(placed.stripBottom).toBeLessThanOrEqual(placed.holeTop);
  // The hole is where the message is, moved along with it.
  const shown = await bubble.boundingBox();
  expect(shown?.y ?? 0).toBeGreaterThanOrEqual(placed.holeTop - 1);
  expect((shown?.y ?? 0) + (shown?.height ?? 0)).toBeLessThanOrEqual(placed.holeBottom + 1);

  // Only for the ring of a mention does the hole reach past the bubble: otherwise what lies
  // round the message showed through it, undimmed, as a light rim.
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.zobel-focus-hole') ?? document.body).padding
    )
  ).toBe('0px');

  // A tap beside it lets everything go back, the message included.
  await page.touchscreen.tap(12, 80);
  await expect(page.locator('.zobel-focus')).toHaveCount(0);
  await settled(page);
  const back = await bubble.boundingBox();
  expect(back?.y).toBeCloseTo(box.y, 0);

  // The system's back closes the menu, and only the menu: the chat stays, it does not slide
  // away to the list under it.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await expect(focus).toBeVisible({ timeout: 10_000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const slid = await page.evaluate(() => {
    const gesture = (window as unknown as { __zobelBack?: { end: (back: () => void) => boolean } })
      .__zobelBack;
    const slides = gesture?.end(() => {
      history.back();
    });
    // What `android-back.ts` does when the gesture takes nothing over.
    if (!slides) history.back();
    return slides;
  });
  expect(slid).toBe(false);
  await expect(page.locator('.zobel-focus')).toHaveCount(0, { timeout: 1_000 });
  await expect(page.locator('.drawer-track.open')).toHaveCount(0);
  await expect(bubble).toBeVisible();
});

test('what sits above the keyboard moves with it', async ({ page, freshLogin }) => {
  // The app's part (ZobelKeyboardMotion.kt) only exists on Android. Here it is a stand-in
  // that records being asked, and the test plays the keyboard.
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__zobelKeyboardNative = {
      setEnabled: (on: boolean) => {
        (window as unknown as Record<string, unknown>).zobelKeyboardAsked = on;
      },
    };
  });
  const me = await freshLogin();
  await bubbleChat(page, me, 'Tastatur');
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).zobelKeyboardAsked)
  ).toBe(true);

  const dock = page.locator('.chat-column > .composer-dock');
  const top = async (): Promise<number> => (await dock.boundingBox())?.y ?? NaN;
  const before = await top();

  // Coming up, the app keeps the page at its height until the keyboard has arrived: the field
  // is moved all the way by the page. Played inside the page, so that a slow test machine does
  // not let the module give the keyboard up for lost in between.
  const rise = await page.evaluate(async () => {
    const keyboard = (
      window as unknown as {
        __zobelKeyboard: {
          prepare: () => void;
          start: (from: number, to: number, ms: number, samples: number[], held: boolean) => void;
          end: () => void;
        };
      }
    ).__zobelKeyboard;
    const dockTop = (): number =>
      document.querySelector('.chat-column > .composer-dock')?.getBoundingClientRect().top ?? NaN;
    keyboard.prepare();
    keyboard.start(0, 300, 200, [0, 0.25, 0.5, 0.75, 1], true);
    const riding = document.querySelectorAll('.chat-column[data-zobel-riding]').length;
    await new Promise((resolve) => setTimeout(resolve, 350));
    const arrived = dockTop();
    keyboard.end();
    return { riding, arrived, held: dockTop() };
  });
  expect(rise.riding).toBe(1);
  expect(rise.arrived).toBeCloseTo(before - 300, 0);
  expect(rise.held).toBeCloseTo(before - 300, 0);
  // Then the layout takes over, and the field stays where it is.
  await page.setViewportSize({ width: 412, height: 615 });
  await expect(page.locator('[data-zobel-riding]')).toHaveCount(0);
  expect(await top()).toBeCloseTo(before - 300, 0);
  expect(await dock.evaluate((node) => node.getAnimations().length)).toBe(0);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(top).toBeCloseTo(before, 0);

  // Going down, the layout is back at full height at once, and the field starts where it was.
  // Room kept free below the chat stands in for the keyboard's room here.
  const fall = await page.evaluate(() => {
    const keyboard = (
      window as unknown as {
        __zobelKeyboard: {
          prepare: () => void;
          start: (from: number, to: number, ms: number, samples: number[], held: boolean) => void;
          end: () => void;
        };
      }
    ).__zobelKeyboard;
    const column = document.querySelector<HTMLElement>('.chat-column');
    const dockTop = (): number =>
      document.querySelector('.chat-column > .composer-dock')?.getBoundingClientRect().top ?? NaN;
    if (column) column.style.paddingBottom = '300px';
    const up = dockTop();
    keyboard.prepare();
    if (column) column.style.paddingBottom = '';
    keyboard.start(300, 0, 4000, [0, 0.25, 0.5, 0.75, 1], false);
    const started = dockTop();
    keyboard.end();
    return { up, started, ended: dockTop() };
  });
  expect(fall.up).toBeCloseTo(before - 300, 0);
  expect(fall.started).toBeCloseTo(before - 300, 0);
  expect(fall.ended).toBeCloseTo(before, 0);
  await expect(page.locator('[data-zobel-riding]')).toHaveCount(0);
  // Above a bar of the system's, as the taskbar of an unfolded phone, the page keeps room for
  // it, which goes to the keyboard once it is up: the field rises by that much less.
  const overBar = await page.evaluate(async () => {
    const keyboard = (
      window as unknown as {
        __zobelKeyboard: {
          prepare: () => void;
          start: (from: number, to: number, ms: number, samples: number[], held: boolean) => void;
          end: () => void;
        };
      }
    ).__zobelKeyboard;
    const root = document.documentElement;
    const dockTop = (): number =>
      document.querySelector('.chat-column > .composer-dock')?.getBoundingClientRect().top ?? NaN;
    root.style.setProperty('--safe-area-inset-bottom', '48px');
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const resting = dockTop();
    keyboard.prepare();
    keyboard.start(0, 300, 200, [0, 0.25, 0.5, 0.75, 1], true);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const arrived = dockTop();
    keyboard.end();
    root.style.removeProperty('--safe-area-inset-bottom');
    return { resting, arrived };
  });
  expect(overBar.arrived).toBeCloseTo(overBar.resting - (300 - 48), 0);
});

test('the back gesture pulls the chat aside while the finger moves', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  await bubbleChat(page, me, 'Zurück');
  const back = (call: BackCall, ...at: number[]): Promise<void> => backGesture(page, call, at);
  const chatOffset = (): Promise<number> =>
    page.evaluate(() => {
      const chat = document.querySelector('.drawer-track > .content-panel');
      return chat ? chat.getBoundingClientRect().left : NaN;
    });

  await back('start', 0, 4, 400, 0);
  for (let x = 20; x <= 164; x += 16) await back('move', 0, x, 400, 0.3);
  await expect.poll(chatOffset).toBeGreaterThan(120);
  // The list shows behind it, and comes forward with the finger.
  expect(await listOffset(page)).not.toBe(0);

  // Sable lets the strip go a frame after the touch is cancelled, so wait for it to be back.
  await back('cancel');
  await expect.poll(chatOffset).toBe(0);
  await settled(page);
  await expect(page.locator('.drawer-track.open')).toHaveCount(0);

  // Let go for good, the system reports "back": the app goes back, and the chat slides on from
  // where the finger left it instead of starting over.
  await back('start', 0, 4, 400, 0);
  for (let x = 20; x <= 164; x += 16) await back('move', 0, x, 400, 0.3);
  await expect.poll(chatOffset).toBeGreaterThan(120);
  const followed = await page.evaluate(() => {
    let least = Infinity;
    const chat = document.querySelector('.drawer-track > .content-panel');
    const track = document.querySelector<HTMLElement>('.drawer-track');
    const record = window as unknown as {
      zobelLeast: number;
      zobelAtBack?: string;
      zobelSlide?: string;
    };
    const watch = (): void => {
      if (chat) least = Math.min(least, chat.getBoundingClientRect().left);
      record.zobelLeast = least;
      requestAnimationFrame(watch);
    };
    watch();
    const gesture = (window as unknown as { __zobelBack?: { end: (back: () => void) => boolean } })
      .__zobelBack;
    const slideStarted = track?.style.transition ?? '';
    const ended = gesture?.end(() => {
      const chatLeft = chat?.getBoundingClientRect().left ?? 0;
      record.zobelAtBack = `${track?.style.transform ?? ''} | ${track?.style.transition ?? ''} | ${String(Math.round(chatLeft))}`;
      history.back();
    });
    record.zobelSlide = track?.style.transition ?? slideStarted;
    return ended;
  });
  expect(followed).toBe(true);
  // The chat sets off for the list at once, as a spring at the finger's speed …
  expect(
    await page.evaluate(() => (window as unknown as { zobelSlide?: string }).zobelSlide)
  ).toMatch(/^transform \d+ms linear\(/);
  // … and the app goes back only once it has arrived, which on a slow phone would otherwise stop
  // the slide halfway. By then the strip has no transition left, so Sable takes the list for
  // settled at once and it answers taps right away.
  await page.waitForFunction(
    () => (window as unknown as { zobelAtBack?: string }).zobelAtBack !== undefined
  );
  const atBack = await page.evaluate(
    () => (window as unknown as { zobelAtBack?: string }).zobelAtBack
  );
  const [, arrivedAt] = /^translateX\(0px\) \| none \| (\d+)$/.exec(atBack ?? '') ?? [];
  // The chat has left the screen: it sits a whole width to the side.
  expect(Number(arrivedAt)).toBeGreaterThan(300);
  await expect(page.locator('.drawer-track > .navigation-panel')).not.toHaveAttribute(
    'inert',
    /.*/,
    {
      timeout: 1_000,
    }
  );
  await expect(page.locator('.drawer-track.open')).toBeVisible();
  await settled(page);
  expect(await chatOffset()).toBeGreaterThan(400);
  expect(
    await page.evaluate(() => (window as unknown as { zobelLeast: number }).zobelLeast)
  ).toBeGreaterThan(100);
});

test('the finger the system takes the gesture from does not end the move', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  await bubbleChat(page, me, 'Finger');
  const back = (call: BackCall, ...at: number[]): Promise<void> => backGesture(page, call, at);
  const chatOffset = (): Promise<number> =>
    page.evaluate(() => {
      const chat = document.querySelector('.drawer-track > .content-panel');
      return chat ? chat.getBoundingClientRect().left : NaN;
    });

  // As on a phone: the finger goes down at the edge and moves a little, and the page sees it.
  // Then Android announces the gesture, and only after that the page hears that the finger was
  // taken away. Sable's pages know one finger, so that used to end the move made for the gesture.
  const cdp = await page.context().newCDPSession(page);
  const y = 400;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 4, y }] });
  for (const x of [14, 26, 38])
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  await back('start', 0, 38, 400, 0);
  await back('move', 0, 54, 400, 0.1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 60, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  for (let x = 70; x <= 198; x += 16) await back('move', 0, x, 400, 0.3);
  await expect.poll(chatOffset).toBeGreaterThan(120);

  // Sable lets the strip go a frame after the touch is cancelled, so wait for it to be back.
  await back('cancel');
  await expect.poll(chatOffset).toBe(0);
  await settled(page);

  // The next finger is an ordinary one again: it can swipe the chat aside itself.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 40, y }] });
  for (let x = 60; x <= 220; x += 20)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  await expect.poll(chatOffset).toBeGreaterThan(120);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await settled(page);
});

test('Settings → About says what the system told of its back gestures', async ({
  page,
  freshLogin,
}) => {
  await freshLogin();
  await page.goto('/settings');
  const about = page.locator('.settings-nav a[href$="/settings/about"]');
  await expect(about).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await settled(page);
  await page.evaluate(() => {
    const gesture = (
      window as unknown as {
        __zobelBack: { start: (...at: number[]) => void; move: (...at: number[]) => void };
      }
    ).__zobelBack;
    gesture.start(0, 4, 400, 0);
    gesture.move(0, 20, 400, 0.1);
    gesture.move(0, 36, 400, 0.2);
    (gesture as unknown as { cancel: () => void }).cancel();
  });
  await settled(page);
  await about.tap();
  await expect(
    page.getByText(
      /Back gesture since the app started: announced by Android 1 times, .* 2 moves reported/
    )
  ).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
});

test('a page of the settings follows the finger, and the list behind comes forward', async ({
  page,
  freshLogin,
}) => {
  await freshLogin();
  await page.goto('/settings');
  await page
    .locator('.settings-nav a[href$="/settings/appearance"]')
    .tap({ timeout: COLD_BOOT_TIMEOUT });
  const content = page.locator('.settings-content');
  await expect(content).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByRole('radiogroup', { name: 'Look' })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);

  const cdp = await page.context().newCDPSession(page);
  const y = 700;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 30, y }] });
  for (let x = 42; x <= 234; x += 12) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  const held = await page.evaluate(
    () =>
      new Promise<{ page: number; list: number; progress: number }>((resolve) => {
        requestAnimationFrame(() => {
          const top = document.querySelector('.settings-content');
          const list = document.querySelector<HTMLElement>('.settings-nav');
          resolve({
            page: top?.getBoundingClientRect().left ?? NaN,
            list: list?.getBoundingClientRect().left ?? NaN,
            progress: Number(list?.style.getPropertyValue('--zobel-back-progress')),
          });
        });
      })
  );
  // The page is where the finger has pulled it, and the list has come half of its way forward.
  expect(held.page).toBeGreaterThan(150);
  expect(held.progress).toBeGreaterThan(0.35);
  expect(held.progress).toBeLessThan(0.65);
  expect(held.list).toBeCloseTo(-412 * 0.3 * (1 - held.progress), 0);

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(content).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/settings');
  // Nothing of the move stays on the list, which is back in its place.
  const atRest = (): Promise<string> =>
    page.evaluate(() => {
      const list = document.querySelector<HTMLElement>('.settings-nav');
      return `${list?.style.getPropertyValue('--zobel-back-progress') ?? '?'}|${String(list?.getBoundingClientRect().left)}`;
    });
  await expect.poll(atRest).toBe('|0');

  // Opening a page, the list glides aside under it: it does not stand in its place behind at once.
  await page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { zobelListLefts: number[] }).zobelListLefts = seen;
    const watch = (): void => {
      const list = document.querySelector('.settings-nav');
      if (list) seen.push(Math.round(list.getBoundingClientRect().left));
      if (seen.length < 240) requestAnimationFrame(watch);
    };
    watch();
  });
  await page.locator('.settings-nav a[href$="/settings/appearance"]').tap();
  await expect(content).toBeVisible();
  await settled(page);
  const lefts = await page.evaluate(
    () => (window as unknown as { zobelListLefts: number[] }).zobelListLefts
  );
  const between = lefts.filter((left) => left < -8 && left > -412 * 0.3 + 8);
  expect(between.length).toBeGreaterThan(2);

  // The system's back without a gesture before it: the page slides away, it is not just gone.
  const left = await page.evaluate(() => {
    const top = document.querySelector<HTMLElement>('.settings-content');
    if (top) {
      new MutationObserver(() => {
        if (top.style.transform.includes('100%'))
          (window as unknown as { zobelSlidAway: boolean }).zobelSlidAway = true;
      }).observe(top, { attributes: true, attributeFilter: ['style'] });
    }
    const gesture = (window as unknown as { __zobelBack?: { end: (back: () => void) => boolean } })
      .__zobelBack;
    return gesture?.end(() => {
      history.back();
    });
  });
  expect(left).toBe(true);
  await expect(content).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { zobelSlidAway?: boolean }).zobelSlidAway)
  ).toBe(true);
  expect(new URL(page.url()).pathname).toBe('/settings');
  await expect.poll(atRest).toBe('|0');
});

test('a tab of the bottom bar is there at once, and the bar marks it when tapped', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await chat(me, 'Tabs');
  await page.goto('/rooms');
  await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  // Watches every frame for a page frozen in a view transition, and for where the marker is.
  await page.evaluate(() => {
    const seen = { frozen: 0, slots: [] as string[] };
    (window as unknown as { zobelTabs: typeof seen }).zobelTabs = seen;
    const watch = (): void => {
      if (
        document
          .getAnimations()
          .some((animation) =>
            (animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith(
              '::view-transition'
            )
          )
      )
        seen.frozen += 1;
      requestAnimationFrame(watch);
    };
    watch();
    document.addEventListener(
      'click',
      () => {
        // Right after the tap has been dealt with, long before the tab has loaded.
        queueMicrotask(() => {
          const bar = [...document.querySelectorAll<HTMLElement>('.mobile-tools')].find(
            (candidate) => candidate.getClientRects().length > 0
          );
          seen.slots.push(
            `${bar?.style.getPropertyValue('--mobile-selected-index') ?? '?'}@${location.pathname}`
          );
        });
      },
      { capture: true }
    );
  });

  const inbox = page.locator('a.mobile-tool[href="/inbox"]');
  await inbox.locator('visible=true').first().tap();
  await expect(page).toHaveURL(/\/inbox$/);
  await settled(page);
  const tabs = await page.evaluate(
    () => (window as unknown as { zobelTabs: { frozen: number; slots: string[] } }).zobelTabs
  );
  expect(tabs.frozen).toBe(0);
  // The marker had left the chats' place while the address was still theirs.
  expect(tabs.slots[0]).toMatch(/^[1-9]\d*@\/rooms$/);
});

test('hover styles need a pointer that can hover', async ({ page, freshLogin }) => {
  await freshLogin();
  const guarded = await page.evaluate(() => {
    const found: boolean[] = [];
    const visit = (rules: CSSRuleList, inHoverMedia: boolean): void => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) {
          visit(rule.cssRules, inHoverMedia || rule.conditionText.includes('hover'));
        } else if (rule instanceof CSSStyleRule && /\.btn:hover/.test(rule.selectorText)) {
          found.push(inHoverMedia);
        }
      }
    };
    for (const sheet of document.styleSheets) visit(sheet.cssRules, false);
    return found;
  });
  expect(guarded.length).toBeGreaterThan(0);
  expect(guarded.every(Boolean)).toBe(true);
});

test('the back gesture takes a thread from the list back to the list, with its chat', async ({
  page,
  installRoomCore,
}) => {
  await installRoomCore('thread_discovery');
  await page.goto('/space/!alpha%3Aexample.test');
  const sidebarThread = page
    .locator('.navigation-panel')
    .getByRole('treeitem', { name: /Release follow-up/ });
  const panel = page.getByRole('region', { name: 'Thread', exact: true });
  const drawer = page.locator('#drawer-toggle');
  await expect(sidebarThread).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await sidebarThread.click();
  await expect(panel).toBeVisible();
  await expect(drawer).toHaveAttribute('aria-pressed', 'false');
  await settled(page);

  // The strip follows the finger, with the thread on the chat: not the thread alone.
  await backGesture(page, 'start', [0, 4, 400, 0]);
  for (let x = 20; x <= 164; x += 16) await backGesture(page, 'move', [0, x, 400, 0.3]);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const chat = document.querySelector('.drawer-track > .content-panel');
        return chat ? chat.getBoundingClientRect().left : 0;
      })
    )
    .toBeGreaterThan(120);
  expect(
    await page.evaluate(() => {
      const thread = document.querySelector('.thread-view');
      const chat = document.querySelector('.drawer-track > .content-panel');
      if (!thread || !chat) return NaN;
      return thread.getBoundingClientRect().left - chat.getBoundingClientRect().left;
    })
  ).toBe(0);

  await page.evaluate(() => {
    const gesture = (window as unknown as { __zobelBack?: { end: (back: () => void) => boolean } })
      .__zobelBack;
    gesture?.end(() => {
      history.back();
    });
  });
  // One gesture, one step: the list, and the thread closed beneath it.
  await expect(drawer).toHaveAttribute('aria-pressed', 'true');
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/space\/!alpha%3Aexample\.test\/!room%3Aexample\.test$/);
  await settled(page);
  expect(await listOffset(page)).toBe(0);
});

test('a "back" without a gesture closes a thread opened in the chat, and the chat stays', async ({
  app,
  page,
  core,
  installRoomCore,
}) => {
  await installRoomCore('ready');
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
  await settled(page);

  // Three-button navigation: Android says "back" with no gesture before it.
  await page.evaluate(() => {
    const gesture = (window as unknown as { __zobelBack?: { end: (back: () => void) => boolean } })
      .__zobelBack;
    const went = gesture?.end(() => {
      history.back();
    });
    if (went !== true) history.back();
  });
  await expect(panel).toBeHidden();
  await settled(page);
  await expect(page.locator('#drawer-toggle')).toHaveAttribute('aria-pressed', 'false');
  expect(
    await page.evaluate(() => {
      const chat = document.querySelector('.drawer-track > .content-panel');
      return chat ? chat.getBoundingClientRect().left : NaN;
    })
  ).toBe(0);
});
