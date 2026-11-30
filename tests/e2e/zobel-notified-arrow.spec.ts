import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * A chat opened from a notification whose message is not among the newest ones loaded: Sable
 * opens the chat around that message and holds it there. The hold never ended, so the chat
 * never went back to following its newest messages and the arrow to them stayed until it was
 * tapped, also at the very end. In Zobel the hold ends once the reader has scrolled on to the
 * newest message (`TimelineList.svelte`).
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
});
test.setTimeout(400_000);

test('the arrow to the newest message goes once the reader is there', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const account = await registerUser(
    homeserver.baseUrl,
    `anna-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const other = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
  await other.setDisplayName('Anna');
  const roomId = await other.createRoom({ preset: 'trusted_private_chat', invite: [me.userId] });
  await me.join(roomId);
  const sent: string[] = [];
  for (let index = 0; index < 160; index += 1)
    sent.push(await other.sendMessage(roomId, `Nachricht ${String(index)}`));

  await page.goto('/rooms');
  await expect(page.locator('.room-row-wrap a').first()).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  // An early message: far from the newest ones the chat would load by itself.
  await page.goto(
    `/to/${encodeURIComponent(roomId)}?notified=${encodeURIComponent(sent[5] ?? '')}`
  );
  await expect(page.getByText('Nachricht 5', { exact: true })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  const arrow = page.getByRole('button', { name: 'Jump to latest' });
  await expect(arrow).toBeVisible();

  // The reader scrolls on, to the last message.
  const last = page.getByText('Nachricht 159', { exact: true });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          let list: HTMLElement | null = document.querySelector('[role="feed"] .message');
          while (list && !/(auto|scroll)/.test(getComputedStyle(list).overflowY))
            list = list.parentElement;
          if (!list) return -1;
          const left = list.scrollHeight - list.clientHeight - list.scrollTop;
          list.scrollTop += Math.min(left, 500);
          return (list.textContent ?? '').includes('Nachricht 159') ? Math.round(left) : 9999;
        }),
      { timeout: 60_000, intervals: [250] }
    )
    .toBe(0);
  await expect(last).toBeVisible();
  // A finger on the chat, as a reader's would be.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 200, y: 560 }],
  });
  for (let y = 520; y >= 200; y -= 40) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(arrow).toHaveCount(0, { timeout: 20_000 });
  await expect(last).toBeVisible();
});
