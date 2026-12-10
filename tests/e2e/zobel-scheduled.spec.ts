import type { Page } from '@playwright/test';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Scheduling a message in Zobel's sheet, after Beeper's (`src/lib/zobel/scheduled/`,
 * `ZobelScheduleSheet.svelte`). The test homeserver has no delayed events (MSC4140), so the
 * device keeps the messages, as on the reader's own server.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

async function chatWithBot(
  page: Page,
  homeserver: { baseUrl: string },
  me: MatrixAdmin
): Promise<{ roomId: string; bot: MatrixAdmin }> {
  const account = await registerUser(
    homeserver.baseUrl,
    `hermes-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const bot = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
  await bot.setDisplayName('Hermes');
  const roomId = await bot.createRoom({ preset: 'trusted_private_chat', invite: [me.userId] });
  await me.join(roomId);
  await bot.sendMessage(roomId, 'Hallo!');
  await page.goto(`/direct/${encodeURIComponent(roomId)}`);
  await expect(page.getByText('Hallo!').first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  return { roomId, bot };
}

async function scheduleText(page: Page, text: string, cancelOnNew = false): Promise<void> {
  const field = page.locator('.chat-column [contenteditable="true"]').first();
  await field.click();
  await page.keyboard.type(text);
  await page.getByRole('button', { name: 'Insert' }).first().click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  const sheet = page.locator('.zobel-schedule');
  await expect(sheet.getByRole('heading', { name: 'Schedule message' })).toBeVisible();
  // As in Beeper: times at a tap, a time of one's own, and the two choices below.
  for (const name of [
    'In an hour',
    'In two hours',
    'Tomorrow',
    'Next week',
    'Pick date and time',
  ]) {
    await expect(sheet.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
  // Without delayed events on the server, this device sends it.
  await expect(sheet.getByRole('radio', { name: 'Server' })).toBeDisabled();
  await expect(sheet.getByRole('radio', { name: 'This device' })).toBeChecked();
  if (cancelOnNew) await sheet.getByRole('switch', { name: /Cancel on new message/ }).click();
  await sheet.getByRole('button', { name: /In an hour/ }).click();
  await expect(sheet).toBeHidden();
  await expect(field).toHaveText('');
}

function pill(page: Page) {
  return page.locator('.scheduled .pill');
}

test('a message scheduled on the device is listed, and goes out when sent now', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  await chatWithBot(page, homeserver, me);
  await scheduleText(page, 'Erinnerung an morgen');

  await expect(pill(page)).toBeVisible();
  await pill(page).click();
  const row = page.locator('.scheduled li').filter({ hasText: 'Erinnerung an morgen' });
  await expect(row).toContainText('from this device');
  await row.getByRole('button').click();
  await page.getByRole('menuitem', { name: 'Send now' }).click();
  await expect(page.locator('.message').filter({ hasText: 'Erinnerung an morgen' })).toBeVisible();
  await expect(pill(page)).toBeHidden();
});

test('a message that fell due while Zobel was closed goes out when it opens', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  await chatWithBot(page, homeserver, me);
  await scheduleText(page, 'Fällig während Zobel zu war');
  await expect(pill(page)).toBeVisible();

  // An hour has passed, as far as the stored message knows.
  await page.evaluate(() => {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.includes('zobel-scheduled-messages')) continue;
      const entries = JSON.parse(localStorage.getItem(key) ?? '[]') as { dueTs: number }[];
      for (const entry of entries) entry.dueTs = Date.now() - 60 * 60 * 1000;
      localStorage.setItem(key, JSON.stringify(entries));
    }
  });
  await page.reload();
  await expect(
    page.locator('.message').filter({ hasText: 'Fällig während Zobel zu war' })
  ).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByText(/went out late/)).toBeVisible();
  await expect(pill(page)).toBeHidden();
});

test('"cancel on new message" drops the message once someone else writes', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const { roomId, bot } = await chatWithBot(page, homeserver, me);
  await scheduleText(page, 'Nur falls keiner antwortet', true);
  await expect(pill(page)).toBeVisible();
  await pill(page).click();
  await expect(page.locator('.scheduled li')).toContainText('cancelled by a new message');

  await bot.sendMessage(roomId, 'Ich war schneller');
  await expect(page.getByText(/a new message came first/)).toBeVisible({ timeout: 30_000 });
  await expect(pill(page)).toBeHidden();
  await expect(
    page.locator('.message').filter({ hasText: 'Nur falls keiner antwortet' })
  ).toHaveCount(0);
});
