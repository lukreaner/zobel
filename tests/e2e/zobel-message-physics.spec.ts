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

test('the lines between messages swing too, and stopping the scroll is no long press', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Linien ${String(Date.now())}` });
  for (let index = 0; index < 28; index += 1) {
    await me.sendMessage(roomId, `Linie ${String(index)} ${'und noch etwas Text '.repeat(3)}`);
    // A line about the room in the middle of the messages.
    if (index === 20) {
      await me.sendStateEvent(roomId, 'm.room.topic', '', { topic: 'Mitten im Gespräch' });
    }
  }
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  await expect(page.getByText(/^Linie 2\d/).first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await page.waitForFunction(() => {
    const feed = document.querySelector('[role="feed"]');
    return (
      feed !== null &&
      feed.scrollHeight - feed.clientHeight - feed.scrollTop < 2 &&
      document.getAnimations().every((animation) => animation.playState !== 'running')
    );
  });
  const cdp = await page.context().newCDPSession(page);

  // How far the day's line and the line about the room were off their place at most.
  const watching = page.evaluate(
    () =>
      new Promise<{ day: number; event: number }>((resolve) => {
        const started = performance.now();
        const furthest = { day: 0, event: 0 };
        const look = (): void => {
          for (const line of document.querySelectorAll<HTMLElement>(
            '[role="feed"] .date-divider'
          )) {
            // What the stylesheet makes of the lag it is told.
            const text = line.querySelector('span');
            const shown = text
              ? Number.parseFloat(getComputedStyle(text).translate.split(' ')[1] ?? '0')
              : 0;
            furthest.day = Math.max(furthest.day, Math.abs(shown));
          }
          for (const part of document.querySelectorAll<HTMLElement>(
            '[role="feed"] .event-row > *'
          )) {
            const shown = Number.parseFloat(part.style.translate.split(' ')[1] ?? '0');
            furthest.event = Math.max(furthest.event, Math.abs(shown));
          }
          if (performance.now() - started < 1200) requestAnimationFrame(look);
          else resolve(furthest);
        };
        requestAnimationFrame(look);
      })
  );
  await flick(cdp);
  // A finger put down while the chat still glides stops it, and stays there.
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 206, y: 400 }],
  });
  const swing = await watching;
  expect(swing.event).toBeGreaterThan(0.5);
  expect(swing.day).toBeGreaterThan(0.5);
  // Held for longer than a long press takes (the 1.2 seconds above): no menu of a message.
  await expect(page.locator('.dialog-content-sheet')).toHaveCount(0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  // The same hold on a chat at rest is a long press.
  await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);
  const box = await page.evaluate(() => {
    const feed = document.querySelector('[role="feed"]')?.getBoundingClientRect();
    if (!feed) return null;
    const middle = feed.top + feed.height / 2;
    for (const bubble of document.querySelectorAll('[role="feed"] .message-content')) {
      const { x, y, width, height } = bubble.getBoundingClientRect();
      if (y > feed.top + 40 && y + height < middle + 200) return { x, y, width, height };
    }
    return null;
  });
  if (!box) throw new Error('no message to press');
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await expect(page.locator('.dialog-content-sheet')).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
});

test('arriving at the end of the chat fast, the messages land on their places and a little past them', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Ende ${String(Date.now())}` });
  for (let index = 0; index < 40; index += 1) {
    await me.sendMessage(
      roomId,
      `Ende ${String(index)} ${'und noch etwas Text '.repeat(index % 4)}`
    );
  }
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  await expect(page.getByText(/^Ende 3\d/).first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await page.waitForFunction(() => {
    const feed = document.querySelector('[role="feed"]');
    return (
      feed !== null &&
      feed.scrollHeight - feed.clientHeight - feed.scrollTop < 2 &&
      document.getAnimations().every((animation) => animation.playState !== 'running')
    );
  });
  const cdp = await page.context().newCDPSession(page);

  // How far a flick carries depends on how fast this machine sends the finger's moves, hence
  // more than one try.
  await expect(async () => {
    // Some way up from the end: further than the finger moves, so the chat arrives there gliding.
    await page.evaluate(() => {
      const feed = document.querySelector('[role="feed"]');
      if (feed) feed.scrollTop = feed.scrollHeight - feed.clientHeight - 420;
    });
    await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);
    // The furthest a message was below its place (behind the scroll) and above it (past its
    // place, after the stop), and whether the chat reached its end.
    const watching = page.evaluate(
      () =>
        new Promise<{ below: number; above: number; atEnd: boolean }>((resolve) => {
          const feed = document.querySelector('[role="feed"]');
          const started = performance.now();
          let below = 0;
          let above = 0;
          const look = (): void => {
            for (const bubble of document.querySelectorAll<HTMLElement>(
              '[role="feed"] .message-content'
            )) {
              const lag = Number.parseFloat(bubble.style.translate.split(' ')[1] ?? '0');
              if (!Number.isFinite(lag)) continue;
              below = Math.max(below, lag);
              above = Math.min(above, lag);
            }
            if (performance.now() - started < 2000) {
              requestAnimationFrame(look);
              return;
            }
            const atEnd =
              feed !== null && feed.scrollHeight - feed.clientHeight - feed.scrollTop < 2;
            resolve({ below, above, atEnd });
          };
          requestAnimationFrame(look);
        })
    );
    // A finger flicking up the screen in long strides, which scrolls toward the newest message.
    const x = 206;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: 620 }],
    });
    for (let y = 556; y >= 300; y -= 64) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const seen = await watching;
    expect(seen.atEnd).toBe(true);
    // Behind the scroll while the chat glides, a message is below its place. When the chat
    // stops, it carries on and lands past its place by some pixels (the medium strength), not
    // by a screenful.
    expect(seen.below).toBeGreaterThan(3);
    expect(seen.above).toBeLessThan(-3);
    expect(seen.above).toBeGreaterThan(-16);
  }).toPass({ timeout: 40_000 });
  await expect.poll(() => offPlace(page), { timeout: 5000 }).toBe(0);
});

test('the app scrolling the chat by itself does not swing the messages', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Ruhe ${String(Date.now())}` });
  for (let index = 0; index < 30; index += 1) {
    await me.sendMessage(
      roomId,
      `Ruhe ${String(index)} ${'und noch etwas Text '.repeat(index % 3)}`
    );
  }
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  await expect(page.getByText(/^Ruhe 2\d/).first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running')
  );
  // As when the app takes rows out of the list a moment after a glide and puts the position
  // right, or keeps the newest message in view: the position changes, and no finger moved it.
  const watching = watchSwing(page);
  await page.evaluate(async () => {
    const feed = document.querySelector('[role="feed"]');
    if (!feed) return;
    for (let step = 0; step < 6; step += 1) {
      feed.scrollTop -= 40;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });
  expect((await watching).most).toBe(0);
});

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, viewport: { width: 1280, height: 800 } });

  test('the bar of actions over a message is hidden while the messages swing', async ({
    page,
    freshLogin,
  }) => {
    const me = await freshLogin();
    const roomId = await me.createRoom({ name: `Leiste ${String(Date.now())}` });
    for (let index = 0; index < 40; index += 1) {
      await me.sendMessage(
        roomId,
        `Leiste ${String(index)} ${'und noch etwas Text '.repeat(index % 3)}`
      );
    }
    await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
    await expect(page.getByText(/^Leiste 3\d/).first()).toBeVisible({
      timeout: COLD_BOOT_TIMEOUT,
    });
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running')
    );
    const feed = page.locator('[role="feed"]');
    const box = await feed.boundingBox();
    if (!box) throw new Error('no feed');
    // Over a message near the middle, so that its bar of actions shows.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const bar = page.locator('[role="feed"] .message-actions').first();
    await expect(bar).toHaveCSS('opacity', '1');

    // For every frame of a fast scroll: whether a message swung, whether the chat said so, and
    // how visible the bar was once it had been saying so for a few frames.
    const watching = page.evaluate(
      () =>
        new Promise<{ swung: number; unmarked: number; mostShown: number }>((resolve) => {
          const started = performance.now();
          let swung = 0;
          let unmarked = 0;
          let markedFor = 0;
          let mostShown = 0;
          const look = (): void => {
            const feed = document.querySelector<HTMLElement>('[role="feed"]');
            const moving = [
              ...document.querySelectorAll<HTMLElement>('[role="feed"] .message-content'),
            ].some((bubble) => {
              const lag = Number.parseFloat(bubble.style.translate.split(' ')[1] ?? '0');
              return Number.isFinite(lag) && Math.abs(lag) > 2;
            });
            const marked = feed?.dataset.zobelSwinging !== undefined;
            markedFor = marked ? markedFor + 1 : 0;
            if (moving) {
              swung += 1;
              if (!marked) unmarked += 1;
            }
            // Sable fades the bar, so it is gone a few frames after the chat says it swings.
            if (markedFor > 20) {
              for (const element of document.querySelectorAll<HTMLElement>(
                '[role="feed"] .message-actions'
              ))
                mostShown = Math.max(mostShown, Number(getComputedStyle(element).opacity));
            }
            if (performance.now() - started < 1500) requestAnimationFrame(look);
            else resolve({ swung, unmarked, mostShown });
          };
          requestAnimationFrame(look);
        })
    );
    for (let turn = 0; turn < 8; turn += 1) await page.mouse.wheel(0, -240);
    const seen = await watching;
    expect(seen.swung).toBeGreaterThan(0);
    expect(seen.unmarked).toBeLessThanOrEqual(1);
    expect(seen.mostShown).toBe(0);
    // At rest again, the message under the pointer shows its bar.
    await expect(page.locator('[role="feed"] .message-actions').first()).toHaveCSS('opacity', '1');
  });
});
