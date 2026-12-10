import { writeFile, mkdir } from 'node:fs/promises';
import type { Page } from '@playwright/test';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

// Survey: screenshots of the main screens with glass, and the opaque surfaces on each.
const OUT = process.env.OUT ?? '/tmp/liquid';
const GLASS = process.env.GLASS ?? 'all';
const THEME = process.env.THEME ?? 'dark';
const DESK = process.env.DESK === '1';
const ONLY = process.env.ONLY?.split(',');
test.use({
  storageState: SIGNED_OUT,
  hasTouch: !DESK,
  isMobile: !DESK,
  viewport: DESK ? { width: 1280, height: 820 } : { width: 412, height: Number(process.env.HEIGHT ?? '915') },
  contextOptions: { reducedMotion: 'reduce' },
  zobelDefaults: true,
});
test.setTimeout(900_000);

async function opaque(page: Page) {
  return page.evaluate(() => {
    const area = innerWidth * innerHeight;
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height < area * 0.015 || r.bottom < 0 || r.top > innerHeight) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const bg = cs.backgroundColor;
      const m = /rgba?\(([^)]+)\)/.exec(bg);
      const alpha = m ? (m[1].split(',')[3] === undefined ? 1 : Number(m[1].split(',')[3])) : bg.includes('/') ? Number(bg.split('/')[1].replace(')', '')) : 0;
      if (alpha < 0.95 && cs.backgroundImage === 'none') continue;
      const cls = [...el.classList].slice(0, 4).join('.');
      out.push(`${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} ${Math.round(r.width)}x${Math.round(r.height)} bg=${bg} bf=${cs.backdropFilter}`);
    }
    return out;
  });
}

test('survey', async ({ page, homeserver, freshLogin }) => {
  await mkdir(OUT, { recursive: true });
  const me = await freshLogin();
  const names = ['Mira', 'Jonas', 'Lea'];
  let firstDm = '';
  for (const name of names) {
    const account = await registerUser(homeserver.baseUrl, `${name.toLowerCase()}-${String(Date.now())}`, LOGIN_PASSWORD);
    const other = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
    await other.setDisplayName(name);
    const roomId = await other.createRoom({ preset: 'trusted_private_chat', invite: [me.userId] });
    await me.join(roomId);
    firstDm ||= roomId;
    for (let i = 0; i < 14; i++) await (i % 2 ? me : other).sendMessage(roomId, `${name} ${String(i)}: ${'Wie läuft es so bei dir? '.repeat(1 + (i % 3))}`);
  }
  for (const name of ['Projekt Zobel', 'Wandergruppe', 'Familie']) {
    const roomId = await me.createRoom({ name });
    await me.sendMessage(roomId, `Willkommen in ${name}`);
  }
  const report: Record<string, string[]> = {};
  const want = (name: string) => !ONLY || ONLY.includes(name);
  const shot = async (name: string) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    report[name] = await opaque(page);
  };
  await page.addInitScript(([glass, theme]) => {
    const prefs = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}');
    localStorage.setItem('sable-preferences', JSON.stringify({ ...prefs, glassLook: glass, theme: theme, showHome: true }));
  }, [GLASS, THEME]);
  await page.goto('/settings/appearance');
  await page
    .getByRole('radiogroup', { name: 'Light or dark' })
    .getByRole('radio', { name: THEME === 'dark' ? 'Dark' : 'Light' })
    .click({ timeout: COLD_BOOT_TIMEOUT });
  await page.waitForTimeout(500);
  if (want('settings-appearance')) await shot('settings-appearance');
  await page.goto('/home');
  await expect(page.getByText('Projekt Zobel').first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  if (want('list')) await shot('list');
  if (want('list-end')) {
    await page.locator('.mobile-navigation .room-nav-content').first().evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shot('list-end');
    report['list-end-geometry'] = [await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)?.getBoundingClientRect();
      const rows = [...document.querySelectorAll('.mobile-navigation .room-row')].map((e) => e.getBoundingClientRect().bottom);
      return JSON.stringify({ bar: r('.mobile-navigation .mobile-tools'), floating: r('.mobile-navigation .zobel-floating-bar'), lastRow: Math.max(...rows), scroller: r('.mobile-navigation .room-nav-content') });
    })];
  }
  if (want('chat')) {
    await page.goto(`/direct/${encodeURIComponent(firstDm)}`);
    await expect(page.getByText(/Mira 13/).first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    await shot('chat');
    await page.locator('.message').filter({ hasText: 'Mira 12' }).locator('.formatted-body, .content-bubble').first().dispatchEvent('contextmenu', { clientX: 200, clientY: 500, button: 2 });
    await shot('chat-menu');
    await page.keyboard.press('Escape');
    const emoji = page.getByRole('button', { name: /emoji/i }).first();
    if (await emoji.isVisible()) { await emoji.click(); await shot('chat-emoji'); await page.keyboard.press('Escape'); }
  }
  for (const [name, path] of [['settings', '/settings'], ['inbox', '/inbox'], ['search', '/search'], ['profile', '/profile'], ['rooms', '/rooms'], ['bots', '/bots'], ['new', '/home']] as const) {
    if (!want(name)) continue;
    await page.goto(path);
    await page.waitForTimeout(1500);
    await expect(page.locator('.drawer-viewport, .desktop-navigation').first()).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    await expect(page.getByText('Starting Zobel')).toHaveCount(0, { timeout: COLD_BOOT_TIMEOUT });
    await page.waitForTimeout(2500);
    if (name === 'new') {
      await page.getByText('New…').first().click();
      await page.waitForTimeout(800);
      const first = page.getByRole('menuitem').first();
      if (await first.isVisible()) await first.click();
    }
    await shot(name);
  }
  await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 1));
});
