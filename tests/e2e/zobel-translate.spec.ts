import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Messages translated by a provider's API (`src/lib/zobel/ai/translate`), which the test plays, and
 * on the device. That takes models of 23 and 37 MB: `ZOBEL_E2E_BERGAMOT` points at a folder with
 * `tren.model`, `tren.lex`, `tren.vocab` and the same for `ende` from Mozilla's catalogue.
 */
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

const models = process.env.ZOBEL_E2E_BERGAMOT;

test('a message is translated on the device, once its language is downloaded', async ({
  page,
  freshLogin,
}) => {
  test.skip(!models, 'needs the models (ZOBEL_E2E_BERGAMOT)');
  const files = ['tr-en', 'en-de'].flatMap((pair) =>
    ['model', 'lex', 'vocab'].map((fileType) => {
      const [fromLang, toLang] = pair.split('-');
      const location = `${pair.replace('-', '')}.${fileType}`;
      const bytes = readFileSync(`${models ?? ''}/${location}`);
      const hash = createHash('sha256').update(bytes).digest('hex');
      const attachment = { location, size: bytes.length, hash };
      return { bytes, record: { fromLang, toLang, fileType, version: '1.0', attachment } };
    })
  );
  const headers = { 'access-control-allow-origin': '*' };
  await page.route('https://firefox.settings.services.mozilla.com/**', (route) =>
    route.fulfill({ json: { data: files.map(({ record }) => record) }, headers })
  );
  let served = 0;
  await page.route('https://firefox-settings-attachments.cdn.mozilla.net/**', (route) => {
    served += 1;
    const name = route.request().url().split('/').at(-1);
    const file = files.find(({ record }) => record.attachment.location === name);
    return route.fulfill({ body: file?.bytes, headers });
  });
  await page.addInitScript(() => {
    if (localStorage.getItem('zobel.ai')) return;
    localStorage.setItem('zobel.ai', JSON.stringify({ translator: 'device', translateTo: 'de' }));
  });
  const shot = async (name: string): Promise<void> => {
    if (!process.env.ZOBEL_SHOTS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.ZOBEL_SHOTS}/${name}.png` });
  };
  const translate = async (text: string) => {
    const message = page.locator('.message').filter({ hasText: text });
    await expect(message).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    await message.locator('.formatted-body').dispatchEvent('contextmenu', { button: 2 });
    await page.getByRole('menuitem', { name: 'Translate' }).click();
    return message;
  };

  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Yemek' });
  await me.sendMessage(roomId, 'Yarın akşam bize gelir misin? Annem yemek yapıyor.');
  await me.sendMessage(roomId, 'Are you coming tomorrow evening?');
  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const turkish = await translate('Yarın');
  await expect(turkish).toContainText('Turkish → German needs a download of 59 MB.');
  expect(served).toBe(0);
  await shot('device-needs');
  await turkish.getByRole('button', { name: 'Download' }).click();
  await expect(turkish).toContainText(/morgen Abend/i, { timeout: 60_000 });
  await shot('device-done');
  expect(served).toBe(6);

  // English to German is there already, and nothing is fetched again.
  const english = await translate('Are you coming');
  await expect(english).toContainText(/morgen Abend/i, { timeout: 30_000 });
  expect(served).toBe(6);

  await page.goto('/settings/ai');
  await expect(page.getByText('Turkish → English')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await page.getByText('Turkish → English').scrollIntoViewIfNeeded();
  await shot('device-settings');
});
