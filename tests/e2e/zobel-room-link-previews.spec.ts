import { expect, test, SIGNED_OUT } from './fixtures/test';

/** A chat can have its link previews switched off while the others keep them. */
const ARTICLE = 'https://example.test/newsletter';

const PREVIEW = {
  'og:url': ARTICLE,
  'og:title': 'Morning newsletter',
  'og:description': 'Everything that happened overnight.',
  'og:site_name': 'Example',
};

test.use({ storageState: SIGNED_OUT });

test('link previews can be switched off for one chat', async ({
  page,
  app,
  timeline,
  homeserverProxy,
  proxiedLogin,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('sable-preferences', JSON.stringify({ urlPreviews: true }));
  });
  homeserverProxy.respond(/GET \/_matrix\/(media|client)\/[^ ]*preview_url/, PREVIEW, {
    times: 50,
  });

  const account = await proxiedLogin();
  const stamp = String(Date.now());
  const newsletters = await account.createRoom({ name: `Newsletters ${stamp}` });
  const friends = await account.createRoom({ name: `Friends ${stamp}` });
  await account.sendMessage(newsletters, `Today: ${ARTICLE}`);
  await account.sendMessage(friends, `Look: ${ARTICLE}`);

  await app.openRoom(newsletters);
  await timeline.expectRevealed();
  await expect(page.locator('.link-preview')).toBeVisible({ timeout: 20_000 });

  await page
    .locator(`.room-row-wrap a[href$="/${encodeURIComponent(newsletters)}"]`)
    .first()
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const toggle = dialog.getByRole('switch', { name: 'Link previews', exact: true });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.screenshot({ path: testInfo.outputPath('room-setting.png') });
  await page.keyboard.press('Escape');

  await expect(timeline.message(`Today: ${ARTICLE}`)).toBeVisible();
  await expect(page.locator('.link-preview')).toHaveCount(0);

  await app.openRoom(friends);
  await timeline.expectRevealed();
  await expect(page.locator('.link-preview')).toBeVisible({ timeout: 20_000 });
});

test('a thread can have its link previews switched off while its chat keeps them', async ({
  page,
  app,
  timeline,
  homeserverProxy,
  proxiedLogin,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('sable-preferences', JSON.stringify({ urlPreviews: true }));
  });
  homeserverProxy.respond(/GET \/_matrix\/(media|client)\/[^ ]*preview_url/, PREVIEW, {
    times: 50,
  });

  const account = await proxiedLogin();
  const room = await account.createRoom({ name: `Links ${String(Date.now())}` });
  const root = await account.sendMessage(room, `Start: ${ARTICLE}`);
  await account.sendMessage(room, `In the thread: ${ARTICLE}`, {
    'm.relates_to': { rel_type: 'm.thread', event_id: root },
  });

  await app.openRoom(room);
  await timeline.expectRevealed();
  await page.locator('.thread-summary').first().click();
  const thread = page.getByRole('region', { name: 'Thread', exact: true });
  await expect(thread).toBeVisible();
  await expect(thread.locator('.link-preview').first()).toBeVisible({ timeout: 20_000 });

  await thread.getByRole('button', { name: 'Turn link previews off in this thread' }).click();
  await expect(thread.locator('.link-preview')).toHaveCount(0);
  await expect(
    thread.getByRole('button', { name: 'Turn link previews on in this thread' })
  ).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: testInfo.outputPath('thread-off.png') });

  // The chat itself keeps its previews.
  await expect(page.locator('.room-view > .timeline .link-preview').first()).toBeVisible();
});
