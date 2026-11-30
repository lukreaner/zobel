import type { CDPSession, Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The list of chats at its ends, and a chat at its own. The list keeps a pull to itself, so that
 * the browser shows its own effect there (Android's stretch, Apple's bounce), and where the
 * browser has none `src/lib/zobel/edge-stretch.ts` stretches both the way Android does. Sable's
 * stop dead.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});
test.setTimeout(240_000);

const LIST = '.room-nav-content';
const CHAT = '.timeline-viewport .viewport';
const SHOTS = process.env.ZOBEL_SHOTS;

/** By how much of its height the list is stretched, and from which end. */
function stretch(page: Page, of = LIST): Promise<{ by: number; from: string; cut: string }> {
  return page.evaluate((selector) => {
    const list = document.querySelector<HTMLElement>(selector);
    const scale = Number.parseFloat(list?.style.scale.split(' ')[1] ?? '1');
    return {
      by: scale - 1,
      from: list?.style.transformOrigin ?? '',
      cut: list?.style.clipPath ?? '',
    };
  }, of);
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

test('a chat stretches at its end under a finger, and not when the app scrolls it there', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Feder ${String(Date.now())}` });
  for (let index = 0; index < 40; index += 1)
    await me.sendMessage(roomId, `Nachricht ${String(index)}`);
  await page.goto(`/to/${encodeURIComponent(roomId)}`);
  await expect(page.getByText('Nachricht 39', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  const gap = (): Promise<number> =>
    page.evaluate((selector) => {
      const chat = document.querySelector(selector);
      return chat ? chat.scrollHeight - chat.clientHeight - chat.scrollTop : NaN;
    }, CHAT);
  await expect.poll(gap).toBeLessThan(1);
  expect((await stretch(page, CHAT)).by).toBe(0);

  // At the newest message and pulled further: the chat gives a little, from its lower edge.
  const cdp = await page.context().newCDPSession(page);
  await drag(cdp, 600, 400);
  await expect.poll(async () => (await stretch(page, CHAT)).by).toBeGreaterThan(0.01);
  const pulled = await stretch(page, CHAT);
  expect(pulled.by).toBeLessThan(0.035);
  expect(pulled.from).toBe('center bottom');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/edge-stretch-chat.png` });
  await lift(cdp);
  await expect
    .poll(() => stretch(page, CHAT), { timeout: 5000 })
    .toEqual({ by: 0, from: '', cut: '' });
  // It is where it was: still at the newest message.
  expect(await gap()).toBeLessThan(1);

  // The app scrolls a chat too, in steps as fast as any flick, while what is below arrives.
  // That is no glide of a finger's, and the chat keeps its shape.
  const most = await page.evaluate(
    (selector) =>
      new Promise<number>((resolve) => {
        const chat = document.querySelector<HTMLElement>(selector);
        if (!chat) throw new Error('no chat');
        const end = chat.scrollHeight - chat.clientHeight;
        const steps = [end - 300, end - 200, end - 100, end];
        const started = performance.now();
        let seen = 1;
        const look = (): void => {
          const next = steps.shift();
          if (next !== undefined) chat.scrollTop = next;
          seen = Math.max(seen, Number.parseFloat(chat.style.scale.split(' ')[1] ?? '1'));
          if (performance.now() - started < 900) requestAnimationFrame(look);
          else resolve(seen - 1);
        };
        // Long enough after the finger for its own glide to be over.
        setTimeout(() => requestAnimationFrame(look), 400);
      }),
    CHAT
  );
  expect(most).toBe(0);
  expect(await gap()).toBeLessThan(1);

  // A tap, as on the arrow down to the newest message, and the app scrolling the chat down in
  // steps right after it: the chat arrives without giving, as a tap is no flick of a finger's.
  await page.evaluate((selector) => {
    const chat = document.querySelector(selector);
    if (chat) chat.scrollTop = chat.scrollHeight - chat.clientHeight - 400;
  }, CHAT);
  await page.locator('.timeline-viewport').getByText('Nachricht 30', { exact: true }).tap();
  const afterTap = await page.evaluate(
    (selector) =>
      new Promise<number>((resolve) => {
        const chat = document.querySelector<HTMLElement>(selector);
        if (!chat) throw new Error('no chat');
        const end = chat.scrollHeight - chat.clientHeight;
        const steps = [end - 300, end - 200, end - 100, end];
        const started = performance.now();
        let seen = 1;
        const look = (): void => {
          const next = steps.shift();
          if (next !== undefined) chat.scrollTop = next;
          seen = Math.max(seen, Number.parseFloat(chat.style.scale.split(' ')[1] ?? '1'));
          if (performance.now() - started < 900) requestAnimationFrame(look);
          else resolve(seen - 1);
        };
        requestAnimationFrame(look);
      }),
    CHAT
  );
  expect(afterTap).toBe(0);
});

test.describe('on Apple’s systems, where lists bounce by themselves', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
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
