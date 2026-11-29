import type { CDPSession, Page } from '@playwright/test';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Messages that swing along when a chat is scrolled (`src/lib/zobel/message-physics.ts`,
 * Appearance → "Messages swing when scrolling").
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  contextOptions: { reducedMotion: 'no-preference' },
});
test.setTimeout(240_000);

/** A finger flicking the chat down the screen, which scrolls toward older messages. */
async function flick(cdp: CDPSession): Promise<void> {
  const x = 206;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 300 }] });
  for (let y = 330; y <= 660; y += 30) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Watches the messages for a while: how many were off their place at once at most, and by how far. */
function watchSwing(page: Page): Promise<{ most: number; furthest: number }> {
  return page.evaluate(
    () =>
      new Promise<{ most: number; furthest: number }>((resolve) => {
        const started = performance.now();
        let most = 0;
        let furthest = 0;
        const look = (): void => {
          const moved = [
            ...document.querySelectorAll<HTMLElement>('[role="feed"] .message-content'),
          ]
            .map((bubble) => Number.parseFloat(bubble.style.translate.split(' ')[1] ?? '0'))
            .filter((offset) => offset !== 0);
          most = Math.max(most, moved.length);
          furthest = Math.max(furthest, ...moved.map(Math.abs));
          if (performance.now() - started < 900) requestAnimationFrame(look);
          else resolve({ most, furthest });
        };
        requestAnimationFrame(look);
      })
  );
}

function offPlace(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>('[role="feed"] .message-content')].filter(
        (bubble) => bubble.style.translate !== ''
      ).length
  );
}

test('messages swing while the chat scrolls, come to rest, and can be switched off', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Schwung ${String(Date.now())}` });
  for (let index = 0; index < 60; index += 1) {
    await me.sendMessage(
      roomId,
      `Schwung ${String(index)} ${'und noch etwas Text '.repeat(index % 4)}`
    );
  }
  const open = async (): Promise<void> => {
    await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
    await expect(page.getByText(/^Schwung 4\d/).first()).toBeVisible({
      timeout: COLD_BOOT_TIMEOUT,
    });
    // At its newest end and with nothing still fading in, so that only the flick moves it.
    await page.waitForFunction(() => {
      const feed = document.querySelector('[role="feed"]');
      return (
        feed !== null &&
        feed.scrollHeight - feed.clientHeight - feed.scrollTop < 2 &&
        document.getAnimations().every((animation) => animation.playState !== 'running')
      );
    });
  };
  await open();
  const cdp = await page.context().newCDPSession(page);

  const watching = watchSwing(page);
  await flick(cdp);
  const swing = await watching;
  expect(swing.most).toBeGreaterThan(2);
  // Medium is the default, which lets a message stay behind by 18 pixels at most.
  expect(swing.furthest).toBeGreaterThan(1);
  expect(swing.furthest).toBeLessThanOrEqual(18);
  // Once the scroll has run out, every message is back where the timeline put it.
  await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);

  await page.goto('/settings/appearance');
  const setting = page.getByRole('button', { name: 'Messages swing when scrolling' });
  await setting.click({ timeout: COLD_BOOT_TIMEOUT });
  await page
    .getByRole('dialog', { name: 'Messages swing when scrolling' })
    .getByRole('radio', { name: 'Off' })
    .click();
  await expect(setting).toContainText('Off');
  await open();
  const still = watchSwing(page);
  await flick(cdp);
  expect((await still).most).toBe(0);
});
