import { readFile } from 'node:fs/promises';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * A voice message that answers one of yours, in a group, in the messenger look: the ring of a
 * mention goes round the player, which stands without a bubble, not round the empty bubble and
 * the transcript under it; and the transcript stays under the player with captions above.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 860 },
  zobelDefaults: true,
});
test.setTimeout(240_000);

test('a voice reply that mentions you is ringed round its player', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('sable-preferences', JSON.stringify({ captionPosition: 'above' }));
    localStorage.setItem(
      'zobel.ai',
      JSON.stringify({ engine: 'api', provider: 'openai', keys: { openai: 'sk-test' } })
    );
  });
  // The transcription never ends, so its progress stays on the screen.
  await page.route(/api\.openai\.com/, () => new Promise(() => {}));

  const me = await freshLogin();
  const roomId = await me.createRoom({ name: 'Gruppe' });
  async function member(name: string): Promise<MatrixAdmin> {
    const account = await registerUser(
      homeserver.baseUrl,
      `${name.toLowerCase()}-${String(Date.now())}`,
      LOGIN_PASSWORD
    );
    const other = new MatrixAdmin(homeserver.baseUrl, account.accessToken, account.userId);
    await me.invite(roomId, other.userId);
    await other.join(roomId);
    return other;
  }
  // Three people, so the chat is a group, where mentions get their ring.
  const mira = await member('Mira');
  await member('Tom');
  const mine = await me.sendMessage(roomId, 'Wie war es heute Morgen?');
  const bytes = await readFile('static/icons/logo-192x192.png');
  const url = await mira.uploadMedia(new Uint8Array(bytes), 'audio/ogg', 'voice.ogg');
  await mira.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.audio',
    body: 'Voice message',
    url,
    info: { mimetype: 'audio/ogg', duration: 3000, size: bytes.byteLength },
    'org.matrix.msc1767.audio': { duration: 3000, waveform: [100, 400, 800, 300, 600] },
    'org.matrix.msc3245.voice': {},
    'm.mentions': { user_ids: [me.userId] },
    'm.relates_to': { 'm.in_reply_to': { event_id: mine } },
  });

  await page.goto(`/rooms/${encodeURIComponent(roomId)}`);
  const voice = page
    .locator('.message.mention-loud')
    .filter({ has: page.locator('.media-frame-audio') });
  await expect(voice).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(voice.locator('.content-bubble')).toHaveCSS('box-shadow', 'none');
  await expect(voice.locator('.media-frame-audio')).toHaveCSS('box-shadow', /1\.5px/);

  await voice.getByRole('button', { name: 'Transcribe' }).click();
  const progress = voice.locator('.voice-transcript.working');
  await expect(progress).toBeVisible();
  const player = await voice.locator('.media-frame-audio').boundingBox();
  const below = await progress.boundingBox();
  expect(player && below && below.y >= player.y + player.height).toBe(true);
});
