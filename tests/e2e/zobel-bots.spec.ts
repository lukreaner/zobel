import { readFile } from 'node:fs/promises';

import { registerUser } from './fixtures/continuwuity';
import { LOGIN_PASSWORD } from './fixtures/loginAccount';
import { MatrixAdmin } from './fixtures/matrix';
import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Bot management (Settings → Bots, `/bots`; `src/lib/zobel/bots`, `src/lib/features/zobel/bots`)
 * against a stand-in for mautrix-discord: a test account that answers the commands as the bridge
 * does, with its texts, a QR code for the login and `guilds` for the servers.
 */
test.use({ storageState: SIGNED_OUT, viewport: { width: 1100, height: 900 } });
test.setTimeout(240_000);

interface SyncEvent {
  type: string;
  sender: string;
  content: { body?: unknown };
}
interface SyncResponse {
  next_batch: string;
  rooms?: {
    invite?: Record<string, unknown>;
    join?: Record<string, { timeline?: { events?: SyncEvent[] } }>;
  };
}

const HELP =
  '<p>This is your management room: prefixing commands with <code>!discord</code> is not required.<br>' +
  'Parameters in [square brackets] are optional, while parameters in &lt;angle brackets&gt; are required.</p>' +
  '<h4>General</h4><p><strong>help</strong> - Show this help message.</p>' +
  '<h4>Authentication</h4><p><strong>login</strong> - Link the bridge to your Discord account by scanning a QR code.<br>' +
  '<strong>logout</strong> - Forget the stored Discord auth token.<br>' +
  '<strong>ping</strong> - Check your connection to Discord</p>' +
  '<h4>Portal management</h4><p><strong>guilds</strong> &lt;status/bridge/unbridge/bridging-mode&gt; [<em>guild ID</em>] [...] - Guild bridging management</p>';

const MODE_TEXT: Record<string, string> = {
  nothing: 'never bridge messages',
  'if-portal-exists': 'bridge messages in existing portals',
  'create-on-message': 'bridge all messages and create portals on first message',
  everything: 'bridge all messages and create portals proactively',
};

/** Answers like mautrix-discord until `stop.done`; every command it got goes into `heard`. */
async function fakeDiscordBridge(
  bot: MatrixAdmin,
  stop: { done: boolean },
  heard: string[]
): Promise<void> {
  const guilds = new Map([
    ['112233445566', { name: 'Zobel-Fans', mode: 'nothing' }],
    ['998877665544', { name: 'Gaming', mode: 'create-on-message' }],
  ]);
  let loggedIn = false;
  const qr = new Uint8Array(await readFile('static/icons/logo-192x192.png'));

  const say = (roomId: string, body: string, html?: string): Promise<string> =>
    bot.sendEvent(roomId, 'm.room.message', {
      msgtype: 'm.notice',
      body,
      ...(html ? { format: 'org.matrix.custom.html', formatted_body: html } : {}),
    });

  async function answer(roomId: string, command: string): Promise<void> {
    const words = command.split(/\s+/);
    if (command === 'help') return void (await say(roomId, 'help', HELP));
    if (command === 'ping')
      return void (await say(
        roomId,
        loggedIn ? "You're logged in as @anna (`4242`)" : "You're not logged in"
      ));
    if (command === 'login') {
      const url = await bot.uploadMedia(qr, 'image/png', 'qr.png');
      await bot.sendEvent(roomId, 'm.room.message', {
        msgtype: 'm.image',
        body: 'https://discord.com/ra/zobel-test',
        filename: 'qr.png',
        url,
        info: { mimetype: 'image/png', w: 192, h: 192, size: qr.length },
      });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      loggedIn = true;
      return void (await say(roomId, 'Successfully logged in as @anna'));
    }
    if (command === 'logout') {
      loggedIn = false;
      return void (await say(roomId, 'Logged out successfully.'));
    }
    if (words[0] === 'guilds' && words[1] === 'status') {
      const items = [...guilds].map(
        ([id, guild]) => `<li>${guild.name} (<code>${id}</code>) - ${MODE_TEXT[guild.mode]}</li>`
      );
      return void (await say(
        roomId,
        'List of guilds',
        `<p>List of guilds:</p><ul>${items.join('')}</ul>`
      ));
    }
    const guild = guilds.get(words[2] ?? '');
    if (words[0] === 'guilds' && guild) {
      if (words[1] === 'bridge')
        guild.mode = words[3] === '--entire' ? 'everything' : 'create-on-message';
      else if (words[1] === 'bridging-mode' && words[3]) guild.mode = words[3];
      else if (words[1] === 'unbridge') guild.mode = 'nothing';
      return void (await say(roomId, 'Successfully bridged guild'));
    }
    await say(roomId, 'Unknown command, use the `help` command for help.');
  }

  let { next_batch: since } = await bot.request<SyncResponse>('GET', 'client/v3/sync?timeout=0');
  while (!stop.done) {
    const sync = await bot.request<SyncResponse>(
      'GET',
      `client/v3/sync?timeout=1000&since=${encodeURIComponent(since)}`
    );
    since = sync.next_batch;
    for (const roomId of Object.keys(sync.rooms?.invite ?? {})) await bot.join(roomId);
    for (const [roomId, room] of Object.entries(sync.rooms?.join ?? {})) {
      for (const event of room.timeline?.events ?? []) {
        if (event.type !== 'm.room.message' || event.sender === bot.userId) continue;
        if (typeof event.content.body !== 'string') continue;
        const command = event.content.body.trim();
        heard.push(command);
        await answer(roomId, command);
      }
    }
  }
}

test('a Discord bridge: logging in, choosing servers and sending its commands', async ({
  page,
  homeserver,
  freshLogin,
}) => {
  const me = await freshLogin();
  const stamp = String(Date.now());
  const registered = await registerUser(homeserver.baseUrl, `discord-${stamp}`, LOGIN_PASSWORD);
  const bot = new MatrixAdmin(homeserver.baseUrl, registered.accessToken, registered.userId);
  await bot.setDisplayName('Discord bridge bot');

  // A bridged chat names the bot in its bridge state, as mautrix-discord's do.
  const portal = await bot.createRoom({ name: `allgemein ${stamp}`, invite: [me.userId] });
  await me.join(portal);
  await bot.sendStateEvent(portal, 'm.bridge', `discord-${stamp}`, {
    bridgebot: bot.userId,
    creator: bot.userId,
    protocol: { id: 'discord', displayname: 'Discord' },
    channel: { id: stamp, displayname: 'allgemein' },
  });

  const stop = { done: false };
  const heard: string[] = [];
  const running = fakeDiscordBridge(bot, stop, heard);

  try {
    await page.goto('/bots');
    const row = page.locator('.bot-row').filter({ hasText: bot.userId });
    await row.click({ timeout: COLD_BOOT_TIMEOUT });

    // The page opens a chat with the bot, asks `help`, then `ping`.
    const account = page.getByRole('region', { name: 'Account' });
    await expect(page.getByText('Not logged in', { exact: true })).toBeVisible({ timeout: 60_000 });
    expect(heard.slice(0, 3)).toEqual(['help', 'ping', 'guilds status']);

    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page.locator('.entry-image')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Logged in', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(account).toContainText('@anna');

    // The servers, and bridging one of them entirely.
    const fans = page.getByRole('combobox', { name: 'What to bridge of Zobel-Fans' });
    await expect(fans).toContainText('Not bridged', { timeout: 30_000 });
    await expect(page.getByRole('combobox', { name: 'What to bridge of Gaming' })).toContainText(
      'Rooms when a message comes'
    );
    await fans.click();
    await page.getByRole('option', { name: 'Everything, all rooms now' }).click();
    await expect(fans).toContainText('Everything, all rooms now', { timeout: 30_000 });
    await expect
      .poll(() => heard, { timeout: 30_000 })
      .toContain('guilds bridge 112233445566 --entire');

    // Unbridging asks first.
    await fans.click();
    await page.getByRole('option', { name: 'Not bridged' }).click();
    await page.getByRole('button', { name: 'Stop bridging', exact: true }).click();
    await expect(fans).toContainText('Not bridged', { timeout: 30_000 });
    await expect.poll(() => heard, { timeout: 30_000 }).toContain('guilds unbridge 112233445566');

    // Every command of `help` as a form.
    await page.getByRole('button', { name: /^guilds/ }).click();
    await page.getByRole('combobox', { name: 'status/bridge/unbridge/bridging-mode' }).click();
    await page.getByRole('option', { name: 'status', exact: true }).click();
    await expect(page.locator('.command-preview')).toHaveText('guilds status');
    await page.getByRole('button', { name: 'Send', exact: true }).first().click();
    await expect.poll(() => heard.filter((command) => command === 'guilds status').length).toBe(4);

    // Answering by hand.
    await page.getByRole('textbox', { name: 'Answer or command' }).fill('ping');
    await page.locator('.bot-answer').getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.bot-log')).toContainText("You're logged in as @anna", {
      timeout: 30_000,
    });
  } finally {
    stop.done = true;
    await running.catch(() => undefined);
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 412, height: 860 }, hasTouch: true, zobelDefaults: true });

  test('the bottom bar offers the pages one chooses, bots among them', async ({
    page,
    freshLogin,
  }) => {
    await freshLogin();
    await page.goto('/settings/sidebar');
    const panel = page.locator('#zobel-bottom-bar');
    await panel.getByRole('switch', { name: 'Bots' }).click({ timeout: COLD_BOOT_TIMEOUT });
    await panel.getByRole('switch', { name: 'Jump to room' }).click();
    await panel.getByRole('button', { name: 'Move Bots up' }).click();

    await page.goto('/inbox');
    // The page's own bar; the drawer behind it holds an inert copy.
    const bar = page.locator('.mobile-tools:visible').last();
    await expect(bar).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });
    const labels = await bar
      .locator('a.mobile-tool')
      .evaluateAll((links) => links.map((link) => link.getAttribute('aria-label')));
    expect(labels).toEqual(['Messages', 'Bots', 'Inbox', 'Manage accounts']);
    await bar.getByRole('link', { name: 'Bots' }).click();
    await expect(page).toHaveURL(/\/bots$/);
    await expect(page.getByRole('heading', { name: 'Bots' })).toBeVisible();
  });
});
