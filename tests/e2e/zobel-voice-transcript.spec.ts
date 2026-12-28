import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Voice messages to text (Settings → AI, `src/lib/zobel/ai`), by the way every build has:
 * a provider's API. The provider here is an OpenAI-compatible address the test answers
 * itself. With `ZOBEL_E2E_STT_URL` pointing at a real one (for example a whisper.cpp server)
 * and `ZOBEL_E2E_VOICE` at a recording, the test sends that and prints what came back.
 */
test.use({ storageState: SIGNED_OUT, viewport: { width: 1100, height: 800 } });
test.setTimeout(240_000);

const realServer = process.env.ZOBEL_E2E_STT_URL;
const voicePath =
  process.env.ZOBEL_E2E_VOICE ??
  fileURLToPath(new URL('fixtures/zobel-voice.ogg', import.meta.url));

test('a voice message can be transcribed, and the transcript folds away', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const registered = await registerUser(homeserver.baseUrl, `lena-${stamp}`, LOGIN_PASSWORD);
  const lena = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
  await lena.setDisplayName('Lena');
  const roomId = await lena.createRoom({ name: `Lena ${stamp}`, invite: [me.userId] });
  await me.join(roomId);

  const voice = new Uint8Array(readFileSync(voicePath));
  const url = await lena.uploadMedia(voice, 'audio/ogg', 'voice.ogg');
  await lena.sendEvent(roomId, 'm.room.message', {
    msgtype: 'm.audio',
    body: 'Voice message',
    url,
    info: { mimetype: 'audio/ogg', size: voice.length, duration: 1500 },
    'org.matrix.msc1767.audio': { duration: 1500, waveform: [100, 400, 800, 600, 300, 900, 200] },
    'org.matrix.msc3245.voice': {},
  });
  await lena.sendMessage(roomId, 'Hörst du mich?');

  const answer = 'Bring bitte noch Brot mit';
  let sent: { model: string | null; language: string | null; size: number } | null = null;
  const base = realServer ?? 'http://stt.zobel.test/v1';
  if (!realServer) {
    await page.route('http://stt.zobel.test/v1/audio/transcriptions', async (route) => {
      const request = route.request();
      const form = await new Request(request.url(), {
        method: 'POST',
        headers: request.headers(),
        body: Uint8Array.from(request.postDataBuffer() ?? []),
      }).formData();
      const file = form.get('file');
      sent = {
        model: form.get('model') as string | null,
        language: form.get('language') as string | null,
        size: file instanceof Blob ? file.size : -1,
      };
      await route.fulfill({
        json: { text: answer },
        headers: { 'access-control-allow-origin': '*' },
      });
    });
  }

  // Off by default: a voice message has no button.
  const room = `/rooms/${encodeURIComponent(roomId)}`;
  await page.goto(room);
  const feed = page.getByRole('feed');
  await expect(feed.getByText('Hörst du mich?')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(feed.getByRole('button', { name: 'Play voice message' })).toBeVisible();
  await expect(feed.getByRole('button', { name: 'Transcribe' })).toHaveCount(0);

  // Settings → AI. In the browser only the API can be chosen.
  await page.goto('/settings/ai');
  const engines = page.getByRole('radiogroup', { name: 'Voice messages to text' });
  await expect(engines).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  await expect(engines.getByRole('radio', { name: /Whisper on this device/ })).toBeDisabled();
  await expect(engines.getByRole('radio', { name: /System recognizer/ })).toBeDisabled();
  await engines.getByRole('radio', { name: /Provider's API/ }).click();
  await page.getByRole('combobox', { name: 'Provider' }).click();
  await page.getByRole('option', { name: 'Your own (OpenAI-compatible)' }).click();
  await page.getByRole('textbox', { name: 'Address of the API' }).fill(base);
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'German' }).click();
  await expect(page.getByText('Transcribing sends the voice message to')).toBeVisible();

  await page.goto(room);
  const transcribe = feed.getByRole('button', { name: 'Transcribe' });
  await transcribe.click({ timeout: COLD_BOOT_TIMEOUT });
  const toggle = feed.getByRole('button', { name: 'Transcript' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true', { timeout: 180_000 });
  const text = feed.locator('.transcript-text');
  if (realServer) {
    console.log(`transcript: ${(await text.textContent()) ?? ''}`);
  } else {
    await expect(text.locator('bdi')).toHaveText(answer);
    await expect(text.getByRole('button', { name: /Play from/ })).toBeVisible();
    expect(sent).toEqual({ model: 'whisper-1', language: 'de', size: voice.length });
  }

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(text).toHaveCount(0);

  // Kept on this device: after a reload the transcript is there, still folded.
  await page.reload();
  await expect(feed.getByRole('button', { name: 'Transcript' })).toHaveAttribute(
    'aria-expanded',
    'false',
    { timeout: COLD_BOOT_TIMEOUT }
  );
  await feed.getByRole('button', { name: 'Transcript' }).click();
  await expect(feed.locator('.transcript-text')).toBeVisible();
});

test("“Transcribe automatically” takes other people's voice messages, or all", async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const registered = await registerUser(homeserver.baseUrl, `lena-${stamp}`, LOGIN_PASSWORD);
  const lena = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
  await lena.setDisplayName('Lena');
  const roomId = await lena.createRoom({ name: `Lena ${stamp}`, invite: [me.userId] });
  await me.join(roomId);

  const voice = new Uint8Array(readFileSync(voicePath));
  const sendVoice = async (sender: MatrixAdmin, body: string): Promise<void> => {
    const url = await sender.uploadMedia(voice, 'audio/ogg', 'voice.ogg');
    await sender.sendEvent(roomId, 'm.room.message', {
      msgtype: 'm.audio',
      body,
      url,
      info: { mimetype: 'audio/ogg', size: voice.length, duration: 1500 },
      'org.matrix.msc3245.voice': {},
    });
  };
  await sendVoice(lena, 'Voice message');
  await sendVoice(me, 'Voice message');
  await lena.sendMessage(roomId, 'Und?');

  let calls = 0;
  await page.route('http://stt.zobel.test/v1/audio/transcriptions', async (route) => {
    calls += 1;
    await route.fulfill({
      json: { text: `Transkript ${String(calls)}` },
      headers: { 'access-control-allow-origin': '*' },
    });
  });

  await page.goto('/settings/ai');
  const engines = page.getByRole('radiogroup', { name: 'Voice messages to text' });
  await engines
    .getByRole('radio', { name: /Provider's API/ })
    .click({ timeout: COLD_BOOT_TIMEOUT });
  await page.getByRole('combobox', { name: 'Provider' }).click();
  await page.getByRole('option', { name: 'Your own (OpenAI-compatible)' }).click();
  await page.getByRole('textbox', { name: 'Address of the API' }).fill('http://stt.zobel.test/v1');
  const auto = page.getByRole('radiogroup', { name: 'Transcribe automatically' });
  await auto.getByRole('radio', { name: "Other people's" }).click();

  const room = `/rooms/${encodeURIComponent(roomId)}`;
  await page.goto(room);
  const feed = page.getByRole('feed');
  await expect(feed.getByText('Und?')).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
  const lenas = feed
    .locator('.message:not(.own)')
    .filter({ has: page.locator('.media-frame-audio') });
  const mine = feed.locator('.message.own').filter({ has: page.locator('.media-frame-audio') });
  // Lena's is transcribed by itself; your own waits for a tap.
  await expect(lenas.locator('.transcript-text bdi')).toHaveText('Transkript 1', {
    timeout: 60_000,
  });
  await expect(mine.getByRole('button', { name: 'Transcribe' })).toBeVisible();
  expect(calls).toBe(1);

  await page.goto('/settings/ai');
  await auto.getByRole('radio', { name: 'All, my own too' }).click({ timeout: COLD_BOOT_TIMEOUT });
  await page.goto(room);
  await expect(mine.locator('.transcript-text bdi')).toHaveText('Transkript 2', {
    timeout: COLD_BOOT_TIMEOUT,
  });
  expect(calls).toBe(2);
});
