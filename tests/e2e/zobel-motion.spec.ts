import type { Page } from '@playwright/test';

import type { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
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
          const track = document.querySelector<HTMLElement>('.drawer-track');
          const list = track?.querySelector(':scope > .navigation-panel');
          resolve({
            progress: Number(track?.style.getPropertyValue('--zobel-drawer-progress')),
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
    return {
      duration: track?.style.getPropertyValue('--zobel-slide-ms'),
      easing: track?.style.getPropertyValue('--zobel-slide-ease'),
    };
  });
  expect(finish.duration).toMatch(/^\d+ms$/);
  expect(finish.easing).toMatch(/^cubic-bezier\(/);
  await expect(page.locator('.drawer-track.open')).toBeVisible();
});

test('a menu rises from the bottom edge, and Sable’s motion is one switch away', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await chat(me, 'Menü');
  await page.goto('/rooms');
  await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  const sheetAnimation = async (): Promise<string> => {
    await page.getByRole('button', { name: 'List options' }).tap();
    const sheet = page.locator('.dialog-content-sheet');
    await expect(sheet).toBeVisible();
    const name = await sheet.evaluate((node) => getComputedStyle(node).animationName);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    return name;
  };
  expect(await sheetAnimation()).toBe('zobel-sheet-in');

  await page.goto('/settings/appearance');
  const motion = page.getByRole('switch', { name: 'Motion and touch feedback like an app' });
  await motion.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.locator('html')).toHaveAttribute('data-zobel-motion', 'off');

  await page.goto('/rooms');
  await expect(row(page, roomId)).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  expect(await sheetAnimation()).not.toBe('zobel-sheet-in');
  await row(page, roomId).tap();
  await expect(page.getByText('Menü 3', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await settled(page);
  expect(await listOffset(page)).toBe(0);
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
