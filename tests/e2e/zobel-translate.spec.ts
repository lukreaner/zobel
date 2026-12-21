import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/** Messages translated by a provider's API (`src/lib/zobel/ai/translate`), which the test plays. */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(180_000);

test('a message is translated under it, and stays so', async ({ page, freshLogin }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('zobel.ai')) return;
    localStorage.setItem(
      'zobel.ai',
      JSON.stringify({
        translator: 'api',
        translateTo: 'de',
        provider: 'custom',
        baseUrl: 'http://llm.zobel.test/v1',
        textModels: { custom: 'test' },
      })
    );
  });
  let asked = 0;
  await page.route('http://llm.zobel.test/v1/chat/completions', async (route) => {
    asked += 1;
    await route.fulfill({
      json: { choices: [{ message: { content: 'Kommst du noch mit ins Kino? 🎬' } }] },
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    });
  });
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Cinema' });
  await me.sendMessage(roomId, 'Still up for the cinema? 🎬');
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const message = page.locator('.message').filter({ hasText: 'Still up' });
  await expect(message).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await message.locator('.formatted-body').dispatchEvent('contextmenu', { button: 2 });
  await page.getByRole('menuitem', { name: 'Translate' }).click();
  await expect(message).toContainText('Kommst du noch mit ins Kino? 🎬');
  if (process.env.ZOBEL_SHOTS) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/translation.png` });
  }

  await page.reload();
  await expect(message).toContainText('Kommst du noch mit', { timeout: COLD_BOOT_TIMEOUT });
  expect(asked).toBe(1);
  await message.getByRole('button', { name: /Translation/ }).click();
  await expect(message).not.toContainText('Kommst du noch mit');
});
