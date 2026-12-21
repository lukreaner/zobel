import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * A voice message plays on in another chat, with a bar at the foot of the list and a card at the
 * top of the other chat (`src/lib/zobel/voice-dock`); voice messages sit in a bubble of their own
 * colour, and the last bubble of a run has a tail, when those are switched on.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

/** A WAV file of a quiet tone, `seconds` long, that the browser can play. */
function wav(seconds: number): Uint8Array {
  const rate = 8000,
    n = rate * seconds,
    buf = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  buf.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  w(36, 'data');
  buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) buf.setInt16(44 + i * 2, Math.sin(i / 8) * 3000, true);
  return new Uint8Array(buf.buffer);
}

test('a voice message plays on in another chat, with a bar to control it', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'sable-preferences',
      JSON.stringify({ bubbleTails: 'last', voiceBubble: true, glassLook: 'bars' })
    );
  });
  const me = await freshLogin();
  const account = await registerUser(
    homeserver.baseUrl,
    `mira-${String(Date.now())}`,
    LOGIN_PASSWORD
  );
  const mira = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
  const roomId = await me.createRoom({ name: 'Wanderung' });
  await me.invite(roomId, mira.userId);
  await mira.join(roomId);
  const other = await me.createRoom({ name: 'Andere' });
  await me.sendMessage(other, 'Hallo hier');
  const bytes = wav(20);
  const url = await mira.uploadMedia(bytes, 'audio/wav', 'voice.wav');
  await mira.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.audio',
    body: 'Voice message',
    url,
    info: { mimetype: 'audio/wav', duration: 20_000, size: bytes.byteLength },
    'org.matrix.msc1767.audio': { duration: 20_000, waveform: [100, 400, 800, 300, 600] },
    'org.matrix.msc3245.voice': {},
  });
  await mira.sendMessage(roomId, 'Super');

  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const last = page.locator('.message').filter({ hasText: 'Super' });
  await expect(last).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  // The bubble ends a run, so it has a tail; the voice message is a bubble of its own.
  await expect
    .poll(() =>
      last
        .locator('.formatted-body')
        .evaluate((bubble) => getComputedStyle(bubble, '::after').content)
    )
    .toBe('""');
  const frame = page.locator('.media-frame-audio').first();
  await expect(frame).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  await page.getByRole('button', { name: 'Play voice message' }).first().click();
  await expect(page.getByRole('button', { name: 'Pause voice message' }).first()).toBeVisible();

  await page.locator('.room-header .back-button').first().click();
  const bar = page.locator('.zobel-voice-dock.bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('Wanderung');
  // With liquid glass the bar is a capsule over the list, above the tab bar and as wide, and the
  // list's floating menu sits just above it.
  await expect(bar).toHaveCSS('backdrop-filter', /blur/);
  const tabs = await page.locator('.mobile-navigation .mobile-tools').boundingBox();
  await expect
    .poll(async () => {
      const box = await bar.boundingBox();
      return box && tabs ? [box.x - tabs.x, tabs.y - (box.y + box.height)].map(Math.round) : null;
    })
    .toEqual([0, 8]);
  const menu = page.locator('.mobile-navigation .zobel-floating-bar');
  await expect
    .poll(async () => {
      const [menuBox, barBox] = await Promise.all([menu.boundingBox(), bar.boundingBox()]);
      return menuBox && barBox ? Math.round(barBox.y - (menuBox.y + menuBox.height)) : null;
    })
    .toBe(16);

  await page.locator('.room-row-wrap').filter({ hasText: 'Andere' }).first().click();
  await expect(page.locator('.message').filter({ hasText: 'Hallo hier' })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  const card = page.locator('.zobel-voice-dock.float');
  await expect(card).toBeVisible();
  const time = card.locator('.zobel-voice-dock-time');
  const first = await time.textContent();
  await expect.poll(() => time.textContent(), { timeout: 5_000 }).not.toBe(first);

  // The cross stops it, and the card goes.
  await card.getByRole('button', { name: 'Stop voice message' }).click();
  await expect(card).toBeHidden();
});

test('speech bubbles get a tail on every message, or on the last of a run', async ({
  page,
  freshLogin,
}) => {
  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Zipfel' });
  await me.sendMessage(roomId, 'Eins');
  await me.sendMessage(roomId, 'Zwei');
  const choose = async (option: string): Promise<void> => {
    await page.goto('/settings/appearance');
    const radio = page
      .getByRole('radiogroup', { name: 'Speech bubbles with a tail' })
      .getByRole('radio', { name: option });
    await radio.click({ timeout: COLD_BOOT_TIMEOUT });
    await expect(radio).toBeChecked();
    await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  };
  await choose('On every message');
  const tail = (text: string) =>
    page
      .locator('.message')
      .filter({ hasText: text })
      .locator('.formatted-body')
      .evaluate((bubble) => getComputedStyle(bubble, '::after').content);
  await expect(page.locator('.message').filter({ hasText: 'Zwei' })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect.poll(() => tail('Eins')).toBe('""');
  await expect.poll(() => tail('Zwei')).toBe('""');

  await choose('Only on the last');
  await expect(page.locator('.message').filter({ hasText: 'Zwei' })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect.poll(() => tail('Zwei')).toBe('""');
  await expect.poll(() => tail('Eins')).toBe('none');
});
