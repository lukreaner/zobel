import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

test.use({ storageState: SIGNED_OUT, zobelDefaults: true });

const accent = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--primary-main').trim()
  );

/** A variable in the editor's picture of the design. */
const pictured = (page: import('@playwright/test').Page, name: string) =>
  page
    .locator('.preview-scope')
    .evaluate((scope, variable) => getComputedStyle(scope).getPropertyValue(variable).trim(), name);

test('a design made in the editor shows live, is saved as a theme and stays', async ({
  page,
  freshLogin,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshLogin();
  await page.goto('/settings/appearance');
  await page
    .getByRole('button', { name: 'Done', exact: true })
    .click({ timeout: 10_000 })
    .catch(() => undefined);
  const start = page.getByRole('button', { name: 'New design' });
  await start.scrollIntoViewIfNeeded({ timeout: COLD_BOOT_TIMEOUT });
  const before = await accent(page);
  await start.click();

  // The editor is a page of its own, over the whole window.
  await expect(page).toHaveURL(/\/design$/);
  const editor = page.getByRole('region', { name: 'Design editor' });
  await expect(editor).toBeVisible();
  await editor.getByRole('textbox', { name: 'Name' }).fill('Orange');
  // The accent's colour input: set as a person would, through its value.
  await editor.getByLabel('Accent', { exact: true }).evaluate((input: HTMLInputElement) => {
    input.value = '#ff8800';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // The picture shows it; the app only when asked to.
  await expect.poll(() => pictured(page, '--primary-main')).toBe('#ff8800');
  expect(await accent(page)).toBe(before);
  await editor.getByRole('checkbox', { name: 'Show it on the whole app' }).check();
  await expect.poll(() => accent(page)).toBe('#ff8800');
  expect(before).not.toBe('#ff8800');
  await page.screenshot({ path: testInfo.outputPath('editor-phone.png') });

  await editor.getByRole('textbox', { name: 'Search all options' }).fill('bubbles');
  await expect(editor.getByText('Your bubbles', { exact: true })).toBeVisible();
  await editor.getByLabel('Your bubbles', { exact: true }).evaluate((input: HTMLInputElement) => {
    input.value = '#00aa55';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => pictured(page, '--zobel-bubble-own')).toBe('#00aa55');
  await page.screenshot({ path: testInfo.outputPath('editor-search.png'), fullPage: false });

  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByText('Orange', { exact: true }).first()).toBeVisible();
  expect(await accent(page)).toBe('#ff8800');

  await page.reload();
  await expect.poll(() => accent(page), { timeout: COLD_BOOT_TIMEOUT }).toBe('#ff8800');

  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/settings/appearance');
  await page
    .getByRole('button', { name: 'Edit', exact: true })
    .first()
    .click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(page.getByRole('region', { name: 'Design editor' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('editor-desktop.png') });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await accent(page)).toBe('#ff8800');
  // Back in the settings, which have not been pushed aside.
  await expect(page.getByRole('button', { name: 'New design' })).toBeVisible();
  expect(
    await page.evaluate(() =>
      Math.max(0, ...[...document.querySelectorAll('*')].map((element) => element.scrollLeft))
    )
  ).toBe(0);
});

test('a theme file is brought into the editor to go on with', async ({ page, freshLogin }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshLogin();
  await page.goto('/design');
  const editor = page.getByRole('region', { name: 'Design editor' });
  await expect(editor).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await editor.locator('input[type="file"]').setInputFiles({
    name: 'Harbour.sable.css',
    mimeType: 'text/css',
    buffer: Buffer.from(
      '/* @sable-theme\nname: Harbour\nkind: dark\n*/\n:root { --primary-main: #33aaff; --bg-container: #0b1d2a; --bg-on-container: #e8f1f7; }\n'
    ),
  });
  await expect(editor.getByRole('textbox', { name: 'Name' })).toHaveValue('Harbour');
  await expect(editor.getByLabel('Accent', { exact: true })).toHaveValue('#33aaff');
  await expect.poll(() => pictured(page, '--primary-main')).toBe('#33aaff');
});
