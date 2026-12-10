import type { Page } from '@playwright/test';

import { nextFrames } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';

/**
 * The steps of the setup as a scroll the browser carries (Appearance → "Native animations",
 * `src/lib/features/auth/flow/AuthRail.svelte`).
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 800 },
  contextOptions: { reducedMotion: 'no-preference' },
});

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

test('a swipe back goes to the step before, and the arrow on to the next', async ({
  auth,
  page,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await page.goto('/settings/about');
  await page.getByRole('button', { name: 'Run setup again' }).click();
  await expect(page).toHaveURL(/\/setup\/profile$/, { timeout: 20_000 });
  await page.locator('.setup-actions').getByRole('button', { name: 'Skip for now' }).click();
  await expect(page).toHaveURL(/\/setup\/notifications$/);
  await expect(page.locator('.rail.native')).toHaveCount(1);
  // The step to it has come to rest.
  await expect(page.locator('.rail.is-navigating')).toHaveCount(0);

  const card = await page.locator('.rail > .auth-card.active').boundingBox();
  if (!card) throw new Error('The step is not laid out.');
  const y = card.y + Math.min(card.height / 2, 150);
  await drag(page, [60, y], [360, y + 5]);
  await expect(page).toHaveURL(/\/setup\/profile$/);

  await auth.nextStageButton.click();
  await expect(page).toHaveURL(/\/setup\/notifications$/);
  // At rest on the step, centred.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const rail = document.querySelector<HTMLElement>('.rail');
        const active = rail?.querySelector<HTMLElement>(':scope > .auth-card.active');
        if (!rail || !active) return Infinity;
        const target = active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2;
        return Math.abs(rail.scrollLeft - target);
      })
    )
    .toBeLessThan(2);
});
