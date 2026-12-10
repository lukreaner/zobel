import type { Page } from '@playwright/test';

import { quietFor, NEGATIVE_SETTLE_MS } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/** Settings → Developer → "Measure motion" (`src/lib/zobel/motion-recorder`). */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  permissions: ['clipboard-read', 'clipboard-write'],
});
test.setTimeout(240_000);

/** Goes to `path` the way a link in the app does, without loading the page again. */
async function follow(page: Page, path: string): Promise<void> {
  await page.evaluate((href) => {
    const link = document.createElement('a');
    link.href = href;
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
}

test('a recording runs while the app is used, stops from its pill and can be copied', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: `Messung ${String(Date.now())}` });
  for (let index = 0; index < 45; index += 1)
    await me.sendMessage(roomId, `Messung ${String(index)}`);

  await page.goto('/settings/developer');
  await page
    .getByRole('button', { name: 'Start', exact: true })
    .click({ timeout: COLD_BOOT_TIMEOUT });
  const pill = page.locator('.zobel-recording-pill');
  await expect(pill).toContainText('Recording');

  // Used meanwhile: another page, a chat scrolled.
  await follow(page, `/rooms/${encodeURIComponent(roomId)}`);
  await expect(page.getByText(/^Messung 4\d$/).first()).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await page.waitForFunction(() => {
    const feed = document.querySelector('[role="feed"]');
    return feed !== null && feed.scrollHeight > feed.clientHeight + 300;
  });
  await page.evaluate(() => {
    const feed = document.querySelector('[role="feed"]');
    if (feed) feed.scrollTop -= 200;
  });
  // The pill survived the navigation, since it is not part of any page.
  await expect(pill).toBeVisible();
  await pill.click();
  await expect(pill).toHaveCount(0);

  await follow(page, '/settings/developer');
  await expect(page.getByText(/^Last recording: \d+ frames in/)).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as {
    frames: number[];
    events: [number, string][];
    device: { userAgent: string };
  };
  expect(copied.frames.length).toBeGreaterThan(10);
  expect(copied.events.some(([, what]) => what.startsWith('page /rooms'))).toBe(true);
  expect(copied.events.some(([, what]) => what.startsWith('scroll'))).toBe(true);
  expect(copied.device.userAgent).toContain('Chrome');
});

test('recording in the background keeps going, and what it has is saved as a file', async ({
  page,
  freshLogin,
}) => {
  await freshLogin();
  await page.goto('/settings/developer');
  const always = page.getByRole('switch', { name: 'Always record in the background' });
  await always.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText('Recording in the background')).toBeVisible();
  // No pill: it records without being seen.
  await expect(page.locator('.zobel-recording-pill')).toHaveCount(0);

  // Used meanwhile: the measuring wakes for it.
  await page.mouse.wheel(0, 300);
  await quietFor(page, NEGATIVE_SETTLE_MS);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save what is there', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^zobel-bewegung-\d{4}-\d\d-\d\d-\d{4}\.json$/);
  const saved = JSON.parse(
    await new Promise<string>((resolve, reject) => {
      void file.createReadStream().then((stream) => {
        let text = '';
        stream.on('data', (chunk: Buffer) => (text += chunk.toString()));
        stream.on('end', () => resolve(text));
        stream.on('error', reject);
      }, reject);
    })
  ) as { background: boolean; frames: number[] };
  expect(saved.background).toBe(true);
  expect(saved.frames.length).toBeGreaterThan(5);

  // Still recording, until it is turned off: then it ends, and the toast offers the file.
  await expect(page.getByText('Recording in the background')).toBeVisible();
  await always.click();
  await expect(page.getByText('Recording stopped.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as file' }).first()).toBeVisible();
});
