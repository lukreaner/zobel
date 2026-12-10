import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { nextFrames } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';

/**
 * The preview of files about to be sent, its swipes carried by the browser as scrolls that snap
 * (Appearance → "Native animations", `src/lib/zobel/motion/scroll-viewer.svelte.ts`).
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

test('swiping goes from file to file, and a swipe down closes the preview', async ({
  page,
  app,
  installRoomCore,
}) => {
  await installRoomCore('ready');
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, scrollSwipe: true }));
  });
  await app.openRooms();
  await app.openRoomFromList('General');
  const image = await readFile('static/icons/logo-512x512.png');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'eins.png', mimeType: 'image/png', buffer: image },
    { name: 'zwei.png', mimeType: 'image/png', buffer: image },
  ]);
  // Not Playwright's click, which scrolls every scroll around it, the strip of list and chat too.
  await page.getByRole('button', { name: 'Preview eins.png' }).dispatchEvent('click');
  const preview = page.getByRole('dialog', { name: 'Attachment preview' });
  await expect(preview.locator('.zobel-viewer-page.current img')).toBeVisible();
  await expect(preview.getByText(/^1 of 2/)).toBeVisible();

  await drag(page, [330, 400], [40, 410]);
  await expect(preview.getByText(/^2 of 2/)).toBeVisible();
  await expect(preview.getByText('zwei.png', { exact: true })).toBeVisible();

  await drag(page, [200, 300], [200, 700]);
  await expect(preview).toBeHidden();
  // The files stay staged.
  await expect(page.getByRole('button', { name: 'Preview zwei.png' })).toBeVisible();
});
