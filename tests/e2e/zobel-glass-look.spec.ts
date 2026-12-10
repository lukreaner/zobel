import type { Page } from '@playwright/test';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { quietFor } from './fixtures/settle';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Liquid glass (Appearance → Look → Liquid glass), on a phone in the messenger look: the
 * message field and the header turn to glass with the messages scrolling on beneath them, and
 * "Everywhere" makes the bubbles translucent too. With `ZOBEL_SHOTS=<directory>` it saves screenshots.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

const SHOTS = process.env.ZOBEL_SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function chooseGlass(page: Page, option: string, theme = 'Dark'): Promise<void> {
  await page.goto('/settings/appearance');
  const radio = page
    .getByRole('radiogroup', { name: 'Liquid glass' })
    .getByRole('radio', { name: option });
  await radio.click({ timeout: COLD_BOOT_TIMEOUT });
  await expect(radio).toBeChecked();
  await page
    .getByRole('radiogroup', { name: 'Light or dark' })
    .getByRole('radio', { name: theme })
    .click();
}

const LINES = [
  'Hast du die Fotos vom Wochenende schon gesehen?',
  'Noch nicht, schick mal!',
  'Kommen gleich, das WLAN hier ist furchtbar langsam',
  'Kein Stress',
  'Wie war denn die Wanderung am Samstag?',
  'Lang, aber die Aussicht oben war der Wahnsinn. Wir waren fast sechs Stunden unterwegs.',
  'Sechs Stunden?! Respekt',
  'Nächstes Mal kommst du mit',
  'Nur wenn es danach Kuchen gibt',
  'Abgemacht 🍰',
  'Ich muss gleich los, schreib dir heute Abend',
  'Bis später!',
];

test('liquid glass lets the messages show through the bars and bubbles', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const account = await registerUser(
    homeserver.baseUrl,
    `mira-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const other = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
  await other.setDisplayName('Mira');
  const roomId = await other.createRoom({ preset: 'trusted_private_chat', invite: [me.userId] });
  await me.join(roomId);
  await me.request('PUT', `client/v3/user/${encodeURIComponent(me.userId)}/account_data/m.direct`, {
    [other.userId]: [roomId],
  });
  for (const [index, line] of LINES.entries()) {
    await (index % 2 === 0 ? other : me).sendMessage(roomId, line);
  }

  await chooseGlass(page, 'Bars and menus');
  await page.goto(`/direct/${encodeURIComponent(roomId)}`);
  const last = page.locator('.message').filter({ hasText: 'Bis später!' });
  await expect(last).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  // The message field is glass and floats over the end of the timeline.
  const composer = page.locator('.chat-column .composer').first();
  await expect(composer).toHaveCSS('backdrop-filter', /blur/);
  const dock = page.locator('.chat-column > .composer-dock');
  await expect(dock).toHaveCSS('position', 'absolute');
  await expect
    .poll(async () => {
      const field = await composer.boundingBox();
      const message = await last.boundingBox();
      return field !== null && message !== null && message.y + message.height <= field.y;
    })
    .toBe(true);
  // Bubbles stay solid with "Bars and menus".
  await expect(last.locator('.formatted-body, .content-bubble').first()).toHaveCSS(
    'backdrop-filter',
    'none'
  );
  await shot(page, 'glass-bars-dark');
  // The header is glass, and messages scroll on beneath it.
  const header = page.locator('.room-header').first();
  await expect(header).toHaveCSS('backdrop-filter', /blur/);
  await page.getByRole('feed').evaluate((feed) => {
    feed.scrollBy(0, -260);
  });
  await shot(page, 'glass-bars-dark-scrolled');

  // The bar of selected messages stands below the glass header, not behind it.
  await page.getByRole('feed').evaluate((feed) => {
    feed.scrollTop = feed.scrollHeight;
  });
  await quietFor(page, 1500);
  const target = last.locator('.formatted-body, .content-bubble').first();
  const spot = await target.boundingBox();
  if (!spot) throw new Error('the message is not on screen');
  await target.dispatchEvent('contextmenu', {
    clientX: spot.x + spot.width / 2,
    clientY: spot.y + spot.height / 2,
    button: 2,
  });
  const select = page.getByRole('menuitem', { name: 'Select', exact: true });
  await expect(select).toBeVisible();
  await select.click();
  const selectionBar = page.locator('.selection-bar');
  await expect(selectionBar).toBeVisible();
  await expect
    .poll(async () => {
      const bar = await selectionBar.boundingBox();
      const top = await header.boundingBox();
      return bar !== null && top !== null && bar.y >= top.y + top.height - 1;
    })
    .toBe(true);
  await shot(page, 'glass-bars-selection');
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(selectionBar).toHaveCount(0);

  await chooseGlass(page, 'Everywhere');
  await page.goto(`/direct/${encodeURIComponent(roomId)}`);
  await expect(last).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  // Bubbles turn translucent, without a blur of their own, which would cost every frame.
  const bubble = last.locator('.formatted-body, .content-bubble').first();
  await expect(bubble).toHaveCSS('background-color', /rgba?\(.*, 0\.\d+\)|color\(.* \/ 0\.\d+\)/);
  await expect(bubble).toHaveCSS('backdrop-filter', 'none');
  await shot(page, 'glass-all-dark');
  await page.getByRole('feed').evaluate((feed) => {
    feed.scrollBy(0, -260);
  });
  await shot(page, 'glass-all-dark-scrolled');

  // The settings stand in groups, as on iOS, solid so what is read stays calm; the choices on a
  // page are clear glass without a blur of their own.
  await page.goto('/settings/appearance');
  const group = page.locator('.settings-content .settings-rows').first();
  await expect(group).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(group).not.toHaveCSS('border-radius', '0px');
  await expect(group).toHaveCSS('backdrop-filter', 'none');
  await expect(page.locator('.dialog-content-settings')).toHaveCSS('background-image', 'none');
  const choice = page.locator('.settings-content .switcher').first();
  await expect(choice).toHaveCSS('background-color', /rgba?\(.*, 0\.\d+\)|color\(.* \/ 0\.\d+\)/);
  await expect(choice).toHaveCSS('backdrop-filter', 'none');

  // The tab bar floats over the end of the chat list as a capsule of glass; the list runs on
  // under it, and its last row stays clear of it.
  await page.goto('/home');
  const tabBar = page.locator('.mobile-navigation .mobile-tools');
  await expect(tabBar).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(tabBar).toHaveCSS('backdrop-filter', /blur/);
  const capsule = await tabBar.boundingBox();
  expect(capsule?.x ?? 0).toBeGreaterThan(0);
  const list = page.locator('.mobile-navigation .room-nav-content');
  await list.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  const reach = await page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const rows = [...document.querySelectorAll('.mobile-navigation .room-row')];
    return {
      listEnd: box('.mobile-navigation .room-nav-content')?.bottom ?? 0,
      bar: box('.mobile-navigation .mobile-tools')?.top ?? 0,
      floating: box('.mobile-navigation .zobel-floating-bar')?.top ?? Infinity,
      lastRow: Math.max(...rows.map((row) => row.getBoundingClientRect().bottom)),
      height: window.innerHeight,
    };
  });
  expect(reach.listEnd).toBeGreaterThan(reach.bar);
  expect(reach.lastRow).toBeLessThanOrEqual(Math.min(reach.bar, reach.floating));
  await shot(page, 'glass-all-list');

  await chooseGlass(page, 'Everywhere', 'Light');
  await page.goto(`/direct/${encodeURIComponent(roomId)}`);
  await expect(last).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await shot(page, 'glass-all-light');

  // Back to no glass: Sable's solid surfaces.
  await chooseGlass(page, 'Off');
  await page.goto(`/direct/${encodeURIComponent(roomId)}`);
  await expect(last).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(composer).toHaveCSS('backdrop-filter', 'none');
  await shot(page, 'glass-off-dark');
});
