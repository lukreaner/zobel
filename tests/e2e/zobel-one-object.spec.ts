import type { Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * A chat grows out of the row it was opened from and shrinks back into it, and can be turned
 * round on its way (Appearance → "Native animations", `src/lib/zobel/motion/morph.ts`,
 * `scroll-drawer.svelte.ts`).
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
  for (let index = 0; index < 12; index += 1)
    await me.sendMessage(roomId, `${name} ${String(index)}`);
  return roomId;
}

function row(page: Page, roomId: string) {
  return page.locator(`.room-row-wrap a[href$="/${encodeURIComponent(roomId)}"]`).first();
}

function shown(page: Page): Promise<number> {
  return page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('.drawer-viewport');
    return viewport ? Math.round((viewport.scrollLeft / viewport.clientWidth) * 100) / 100 : NaN;
  });
}

/** The moves of the chat page the app starts, from where to where it is drawn down the page. */
async function recordMoves(page: Page): Promise<void> {
  await page.addInitScript(() => {
    /** `[from, to, when it started, how long it takes]`. */
    const moves: [number, number, number, number][] = [];
    (window as unknown as { zobelMoves: typeof moves }).zobelMoves = moves;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      options?: number | KeyframeAnimationOptions
    ) {
      if (this.matches('.drawer-track > .content-panel') && Array.isArray(keyframes)) {
        const down = (frame: Keyframe | undefined): number =>
          Number.parseFloat(String(frame?.translate ?? '0px 0px').split(' ')[1] ?? '0');
        const [first, last] = [keyframes.at(0), keyframes.at(-1)];
        if (first?.clipPath !== undefined) {
          const duration = typeof options === 'object' ? Number(options.duration ?? 0) : 0;
          moves.push([down(first), down(last), performance.now(), duration]);
          // Sent back a moment after it started to grow, as a hurried reader would.
          const back = (window as unknown as { zobelBackAfterMs?: number }).zobelBackAfterMs;
          if (back !== undefined && moves.length === 1) {
            setTimeout(() => document.getElementById('drawer-toggle')?.click(), back);
          }
        }
      }
      return animate.call(this, keyframes, options);
    };
  });
}

function moves(page: Page): Promise<[number, number, number, number][]> {
  return page.evaluate(() =>
    (window as unknown as { zobelMoves: [number, number, number, number][] }).zobelMoves.filter(
      ([from, to]) => Math.abs(from - to) > 0.5
    )
  );
}

const settled = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.getAnimations().filter((animation) => animation.timeline === document.timeline)
              .length
        ),
      { timeout: 15_000 }
    )
    .toBe(0);

/** Taps the chat's row until the chat is on its way: a list still sorting itself may miss a tap. */
async function tapRow(page: Page, roomId: string): Promise<void> {
  const opened = (): boolean => page.url().includes(encodeURIComponent(roomId));
  await expect(async () => {
    if (!opened()) await row(page, roomId).tap();
    await expect.poll(opened, { timeout: 4000 }).toBe(true);
  }).toPass({ timeout: 30_000 });
}

async function openList(page: Page, me: MatrixAdmin): Promise<string> {
  for (let index = 0; index < 6; index += 1) await chat(me, `Neben ${String(index)}`);
  const roomId = await chat(me, 'Wachsen');
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await page.goto('/rooms');
  await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  // The list has stopped putting its rows in order: a row is tapped where it stays.
  await settled(page);
  return roomId;
}

test('a chat grows out of its row and shrinks back into it', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  await recordMoves(page);
  const roomId = await openList(page, me);
  // Where the row is in the page the chat comes in, which is where the chat starts out.
  const pageTop = (await page.locator('.drawer-viewport').boundingBox())?.y ?? 0;
  const rowTop = Math.round(((await row(page, roomId).boundingBox())?.y ?? 0) - pageTop);

  await tapRow(page, roomId);
  await expect.poll(() => shown(page), { timeout: 20_000 }).toBe(1);
  await settled(page);
  // It came up from its row to the top of the page in one move. (The list may have put the row
  // a little elsewhere between measuring it and the tap.)
  let made = await moves(page);
  expect(made).toHaveLength(1);
  expect(made[0][0]).toBeGreaterThan(rowTop - 250);
  expect(made[0][0]).toBeLessThan(rowTop + 250);
  expect(made[0][1]).toBe(0);
  await expect(page.getByText('Wachsen 11', { exact: true })).toBeVisible();

  // The list may have put the chat elsewhere since: it goes back to where its row is now.
  const backTop = Math.round(((await row(page, roomId).boundingBox())?.y ?? 0) - pageTop);
  await page.locator('#drawer-toggle').dispatchEvent('click');
  await expect.poll(() => shown(page), { timeout: 20_000 }).toBe(0);
  await settled(page);
  made = await moves(page);
  expect(made).toHaveLength(2);
  expect(made[1][0]).toBe(0);
  expect(Math.abs(made[1][1] - backTop)).toBeLessThan(3);
  await expect(row(page, roomId)).toBeVisible();
});

test('a chat sent back while it grows turns round from where it is', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  await recordMoves(page);
  const roomId = await openList(page, me);
  // Back before it has grown all the way: 80 ms after it started.
  await page.evaluate(() => {
    (window as unknown as { zobelBackAfterMs: number }).zobelBackAfterMs = 80;
  });
  await tapRow(page, roomId);
  await expect.poll(() => shown(page), { timeout: 20_000 }).toBe(0);
  await settled(page);
  const made = await moves(page);
  // The way back starts where the chat was on its way up, between its row and the top, not at
  // either: it turned round in the middle of the move. (Unless the page was so busy building
  // the chat that the back came only once the chat was up: then it goes the whole way back.)
  expect(made).toHaveLength(2);
  const [up, back] = made;
  const midway = back[2] - up[2] < up[3] - 20;
  if (midway) {
    expect(back[0]).toBeGreaterThan(up[1] + 1);
    expect(back[0]).toBeLessThan(up[0] - 1);
  } else expect(back[0]).toBe(up[1]);
  expect(back[1]).toBeGreaterThan(0);
  await expect(row(page, roomId)).toBeVisible();
});
