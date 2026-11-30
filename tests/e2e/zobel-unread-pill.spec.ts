import type { Page } from '@playwright/test';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The note at the top of a chat that there are new messages further up. Sable's bar across the
 * chat spelled out its two actions whenever the window was wide, also in a chat that is narrow
 * because the list stands beside it, as on an unfolded phone: the words then wrapped letter by
 * letter. Zobel goes by the room the chat has, and in the messenger look the bar is a pill that
 * floats over the messages (`messenger-look.css`).
 */
test.use({ storageState: SIGNED_OUT, viewport: { width: 1000, height: 420 } });

const room = '!room:example.test';
const notified = `/to/${encodeURIComponent(room)}?notified=${encodeURIComponent('$general-12:example.test')}`;

interface Measured {
  floatWidth: number;
  floatCentre: number;
  barWidth: number;
  barHeight: number;
  barCentre: number;
  wordsShown: number;
  radius: number;
}

function measure(page: Page): Promise<Measured> {
  return page.evaluate(() => {
    const float = document.querySelector('.unread-float');
    const bar = document.querySelector('.unread-bar');
    if (!float || !bar) throw new Error('no note of new messages');
    const around = float.getBoundingClientRect();
    const rect = bar.getBoundingClientRect();
    return {
      floatWidth: around.width,
      floatCentre: around.left + around.width / 2,
      barWidth: rect.width,
      barHeight: rect.height,
      barCentre: rect.left + rect.width / 2,
      wordsShown: [...bar.querySelectorAll('.unread-action')].filter(
        (words) => words.getClientRects().length > 0
      ).length,
      radius: parseFloat(getComputedStyle(bar).borderTopLeftRadius),
    };
  });
}

test('new messages further up are told without words that wrap, and as a pill in the messenger look', async ({
  page,
  timeline,
  installRoomCore,
}, testInfo) => {
  await installRoomCore('unread');
  await page.goto(notified);
  await timeline.expectRevealed({ timeout: COLD_BOOT_TIMEOUT });
  const jump = page.getByRole('button', { name: 'Jump to unread' });
  await expect(jump).toBeVisible();

  // Sable's bar in a chat that is narrow beside the list: one line, the actions as icons.
  const narrow = await measure(page);
  expect(narrow.floatWidth).toBeLessThan(700);
  expect(narrow.wordsShown).toBe(0);
  expect(narrow.barHeight).toBeLessThan(56);
  await page.screenshot({ path: testInfo.outputPath('bar-narrow.png') });

  // With room for them, the words are there as before.
  await page.setViewportSize({ width: 1700, height: 420 });
  await expect.poll(async () => (await measure(page)).wordsShown).toBe(2);
  expect((await measure(page)).barHeight).toBeLessThan(56);

  // The messenger look, set the way `trackChatLook()` sets it.
  await page.evaluate(() => {
    document.documentElement.dataset.zobelLook = 'messenger';
  });
  for (const width of [1700, 1000]) {
    await page.setViewportSize({ width, height: 420 });
    await expect.poll(async () => (await measure(page)).wordsShown).toBe(0);
    const pill = await measure(page);
    expect(pill.barWidth).toBeLessThan(pill.floatWidth * 0.6);
    expect(Math.abs(pill.barCentre - pill.floatCentre)).toBeLessThan(2);
    expect(pill.barHeight).toBeLessThan(56);
    expect(pill.radius).toBeGreaterThan(pill.barHeight / 2 - 1);
    await page.screenshot({ path: testInfo.outputPath(`pill-${String(width)}.png`) });
  }

  // It still does what the bar did.
  await expect(page.getByRole('button', { name: 'Mark as read' })).toBeVisible();
  await jump.click();
  await expect(timeline.message('General message 5')).toBeInViewport();
  await expect(jump).toHaveCount(0);
});
