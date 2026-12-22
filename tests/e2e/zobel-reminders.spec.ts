import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Times in messages that can be tapped (`src/lib/zobel/dates`), reminders of messages and chats
 * put off (`src/lib/zobel/reminders`), and voice messages found by their transcript
 * (`src/lib/features/zobel/search`).
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

const SHOTS = process.env.ZOBEL_SHOTS;

test('a time in a message is tapped, reminds and comes back above the chats', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const shot = async (name: string): Promise<void> => {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  };
  const me = await freshLogin();
  const registered = await registerUser(
    homeserver.baseUrl,
    `lena-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const lena = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
  await lena.setDisplayName('Lena');
  const roomId = await lena.createRoom({ name: 'Kino', invite: [me.userId] });
  await me.join(roomId);
  const other = await me.createRoom({ name: 'Andere' });
  await me.sendMessage(other, 'Hallo');
  await lena.sendMessage(roomId, 'Kommst du morgen um 15 Uhr mit ins Kino?');

  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const message = page.locator('.message').filter({ hasText: 'ins Kino' });
  await expect(message).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  // Where "morgen um 15 Uhr" stands, which has no element of its own.
  const spot = async (): Promise<{ x: number; y: number }> =>
    page.evaluate(() => {
      const marks = [...(CSS.highlights.get('zobel-date') ?? [])] as Range[];
      const box = marks[0].getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
  await expect
    .poll(() =>
      page.evaluate(() => [...(CSS.highlights.get('zobel-date') ?? [])].map(String).join())
    )
    .toBe('morgen um 15 Uhr');
  await page.waitForTimeout(600);
  await shot('dates-chat');
  const { x, y } = await spot();
  await page.touchscreen.tap(x, y);
  const sheet = page.getByRole('dialog', { name: /3:00 PM|15:00/ });
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(500);
  await shot('dates-sheet');

  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save for a calendar (.ics)' }).click();
  expect((await download).suggestedFilename()).toBe('Kommst du morgen um 15 Uhr mit ins Kino.ics');

  await page.touchscreen.tap(x, y);
  await sheet.getByRole('button', { name: 'Remind me then' }).click();
  await expect(sheet).toBeHidden();
  await page.locator('.room-header .back-button').first().click();

  // Waiting under the list, and above it once its time has come.
  const later = page.getByRole('treeitem', { name: 'Later · 1' });
  await later.click();
  await expect(page.locator('.zobel-coming')).toContainText('ins Kino');
  await page.clock.install();
  const due = page.getByRole('region', { name: 'Due reminders' });
  await expect(due).toBeHidden();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith('zobel-reminders:@'));
    if (!key) throw new Error('no reminder stored');
    const entries = JSON.parse(localStorage.getItem(key) ?? '[]') as { at: number }[];
    localStorage.setItem(
      key,
      JSON.stringify(entries.map((e) => ({ ...e, at: Date.now() - 1000 })))
    );
  });
  await page.goto('/home');
  await expect(due).toContainText('ins Kino', { timeout: COLD_BOOT_TIMEOUT });
  await page.clock.runFor(1000);
  await shot('reminder-due');
  await due.getByRole('button', { name: 'Tick off' }).click();
  await expect(due).toBeHidden();
});

test('a chat put off leaves the list and comes back with a new message', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const registered = await registerUser(
    homeserver.baseUrl,
    `paul-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const paul = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
  const roomId = await paul.createRoom({ name: 'Umzug', invite: [me.userId] });
  await me.join(roomId);
  await paul.sendMessage(roomId, 'Kannst du helfen?');
  await me.sendMessage(await me.createRoom({ name: 'Andere' }), 'Hallo');

  await page.goto('/home');
  const row = page.locator('.room-row-wrap').filter({ hasText: 'Umzug' });
  await expect(row).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await row.locator('a').first().dispatchEvent('contextmenu', { button: 2 });
  await page.getByRole('menuitem', { name: 'Snooze' }).click();
  const sheet = page.getByRole('dialog', { name: 'Snooze chat' });
  await sheet.getByRole('button', { name: /Tomorrow/ }).click();
  await expect(row).toBeHidden();
  await page.getByRole('treeitem', { name: 'Later · 1' }).click();
  await expect(row).toBeVisible();
  await page.getByRole('treeitem', { name: 'Later · 1' }).click();
  await expect(row).toBeHidden();

  await paul.sendMessage(roomId, 'Hat sich erledigt!');
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('treeitem', { name: /Later/ })).toHaveCount(0);
});

test('a voice message is found by what was said in it', async ({ page, freshLogin }) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Werkstatt' });
  const url = await me.uploadMedia(new Uint8Array(64), 'audio/ogg', 'voice.ogg');
  const eventId = await me.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.audio',
    body: 'Voice message',
    url,
    info: { mimetype: 'audio/ogg', size: 64, duration: 1500 },
    'org.matrix.msc3245.voice': {},
  });
  await page.addInitScript(
    ([key, id]) => {
      const text = 'Der Peugeot ist bis Donnerstag in der Werkstatt';
      localStorage.setItem(
        key,
        JSON.stringify([[id, { text, language: 'de', engine: 'api', at: Date.now() }]])
      );
    },
    [`zobel.ai.transcripts:${me.userId}`, eventId]
  );
  await page.goto('/search?q=peugeot%20werk');
  const hits = page.getByRole('region', { name: '1 voice message' });
  await expect(hits).toContainText('Der Peugeot ist bis Donnerstag', {
    timeout: COLD_BOOT_TIMEOUT,
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/transcript-search.png` });
  await hits.getByRole('button').click();
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(eventId)));
});
