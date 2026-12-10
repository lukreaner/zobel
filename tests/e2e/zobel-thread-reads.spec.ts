import type { Page } from '@playwright/test';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { quietFor } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Threads read in the app stay read once it starts again (`src/lib/zobel/thread-reads.svelte.ts`).
 * The test homeserver, Continuwuity, keeps one read receipt per chat and drops the thread it
 * was for, as the reader's server does: the thread read first lost its receipt to the one read
 * after it and came back with a dot in the chat list.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

function dots(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.navigation-panel .thread-row')].map(
      (row) =>
        `${row.textContent.trim().slice(0, 24)}:${row.querySelector('.thread-unread-dot') ? 'unread' : 'read'}`
    )
  );
}

test('threads read in the chat list stay read after a restart', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const account = await registerUser(
    homeserver.baseUrl,
    `hermes-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const bot = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
  await bot.setDisplayName('Hermes');
  const roomId = await bot.createRoom({ preset: 'trusted_private_chat', invite: [me.userId] });
  await me.join(roomId);
  await me.request('PUT', `client/v3/user/${encodeURIComponent(me.userId)}/account_data/m.direct`, {
    [bot.userId]: [roomId],
  });
  for (const topic of ['Richte bitte SSH ein', 'Schau nach der Bridge']) {
    const root = await me.sendMessage(roomId, topic);
    for (let index = 0; index < 3; index += 1) {
      await bot.sendMessage(roomId, `${topic}: Antwort ${String(index)}`, {
        'm.relates_to': {
          rel_type: 'm.thread',
          event_id: root,
          is_falling_back: true,
          'm.in_reply_to': { event_id: root },
        },
      });
    }
  }

  await page.goto('/direct');
  const rows = page.locator('.navigation-panel .thread-row');
  await expect(rows).toHaveCount(2, { timeout: COLD_BOOT_TIMEOUT });
  const read = async (index: number): Promise<void> => {
    await rows.nth(index).locator('a').first().click();
    await expect(page.getByRole('region', { name: 'Thread', exact: true })).toBeVisible();
    await expect(page.getByText('Antwort 2').last()).toBeVisible();
    await page.goBack();
    await expect(page.locator('#drawer-toggle')).toHaveAttribute('aria-pressed', 'true');
  };

  // Reading one thread leaves the other unread.
  await read(0);
  await expect
    .poll(() => dots(page), { timeout: 20_000 })
    .toContainEqual(expect.stringMatching(/:unread$/));
  await read(1);
  await expect.poll(() => dots(page)).not.toContainEqual(expect.stringMatching(/:unread$/));

  // Started again, neither has a dot, though the server kept the receipt of the second alone.
  await page.reload();
  await expect(rows).toHaveCount(2, { timeout: COLD_BOOT_TIMEOUT });
  // The chat list learns of unread threads from the inbox a little after it shows them.
  await quietFor(page, 8000);
  expect(await dots(page)).not.toContainEqual(expect.stringMatching(/:unread$/));
});
