import { describe, expect, test } from 'vitest';

import {
  buildCommand,
  formComplete,
  guildModeCommands,
  parseArgs,
  parseGuilds,
  parseHelp,
  parseLoginFlows,
  parseLogins,
  parsePing,
  replyText,
} from './replies';

// What mautrix's bridges send, as Markdown rendered with hard line breaks.
const MEGABRIDGE_HELP =
  '<p>This is your management room: prefixing commands with <code>!wa</code> is not required.<br>' +
  'Parameters in [square brackets] are optional, while parameters in &lt;angle brackets&gt; are required.</p>\n' +
  '<h4>General</h4>\n<p><strong>cancel</strong> - Cancel an ongoing action.<br>' +
  '<strong>help</strong> - Show this help message.</p>\n' +
  '<h4>Authentication</h4>\n<p><strong>list-logins</strong> - List your logins<br>' +
  '<strong>login</strong> [<em>flow ID</em>] - Log into the bridge<br>' +
  '<strong>logout</strong> &lt;<em>login ID</em>&gt; - Log out of the bridge</p>\n' +
  '<h4>Starting and managing chats</h4>\n<p><strong>delete-chat</strong> [--for-everyone] - Delete the current chat on the remote network<br>' +
  '<strong>start-chat</strong> [<em>login ID</em>] &lt;<em>identifier</em>&gt; - Start a direct chat with the given user</p>';

describe('help', () => {
  test('reads sections, commands and their parameters', () => {
    const help = parseHelp(replyText(MEGABRIDGE_HELP));
    expect(help?.prefix).toBe('!wa');
    expect(help?.managementRoom).toBe(true);
    expect(help?.sections.map((section) => section.name)).toEqual([
      'General',
      'Authentication',
      'Starting and managing chats',
    ]);
    const auth = help?.sections[1].commands ?? [];
    expect(auth.map((command) => command.name)).toEqual(['list-logins', 'login', 'logout']);
    expect(auth[1].params).toEqual([{ kind: 'text', label: 'flow ID', required: false }]);
    expect(auth[2].params).toEqual([{ kind: 'text', label: 'login ID', required: true }]);
    const chats = help?.sections[2].commands ?? [];
    expect(chats[0].params).toEqual([{ kind: 'flag', flag: '--for-everyone', required: false }]);
    expect(chats[1].params).toHaveLength(2);
  });

  test('outside the management room the bot asks for its prefix', () => {
    const help = parseHelp(
      'This is not your management room: prefixing commands with `!signal` is required.\n' +
        '#### General\n**help** - Show this help message.'
    );
    expect(help).toMatchObject({ prefix: '!signal', managementRoom: false });
  });

  test('a reply that lists no commands is no help', () => {
    expect(parseHelp('Unknown command, use the `help` command for help.')).toBeNull();
  });
});

describe('arguments', () => {
  test("mautrix-discord's arguments lines", () => {
    expect(parseArgs('<user/bot/oauth> <_token_>')).toEqual([
      {
        kind: 'choice',
        label: 'user/bot/oauth',
        required: true,
        options: ['user', 'bot', 'oauth'],
      },
      { kind: 'text', label: 'token', required: true },
    ]);
    expect(parseArgs('[--replace[=delete]] <_channel ID_>')).toEqual([
      { kind: 'flag', flag: '--replace', required: false },
      { kind: 'text', label: 'channel ID', required: true },
    ]);
    expect(parseArgs('<status/bridge/unbridge/bridging-mode> [_guild ID_] [...]')[2]).toEqual({
      kind: 'rest',
      label: '…',
      required: false,
    });
  });

  test('a line that does not split into brackets is one free field', () => {
    expect(parseArgs('[room ID] <​--url URL> OR <​--create [name]>')).toEqual([
      { kind: 'rest', label: '[room ID] <--url URL> OR <--create [name]>', required: false },
    ]);
  });

  test('builds the command line from a form', () => {
    const params = parseArgs('[_login ID_] <_identifier_> [--report-spam] [<​--name NAME>]');
    expect(buildCommand('start-chat', params, ['', '+4917', true, 'Anna'])).toBe(
      'start-chat +4917 --report-spam --name Anna'
    );
    expect(formComplete(params, ['', '', true])).toBe(false);
    expect(formComplete(params, ['', '+4917'])).toBe(true);
  });
});

describe('logins', () => {
  test('list-logins', () => {
    expect(
      parseLogins('\n\n* `4917123` (+49 171 23) - `CONNECTED`\n* `abc` (Anna) - `BAD_CREDENTIALS`')
    ).toEqual([
      { id: '4917123', name: '+49 171 23', state: 'CONNECTED' },
      { id: 'abc', name: 'Anna', state: 'BAD_CREDENTIALS' },
    ]);
    expect(parseLogins("You're not logged in")).toEqual([]);
    expect(parseLogins('Something else')).toBeNull();
  });

  test('ping', () => {
    expect(parsePing("You're logged in as @anna (`1234`)")).toBe('in');
    expect(parsePing("You're not logged in")).toBe('out');
    expect(parsePing("You're logged in, but the Discord connection seems to be dead 💥")).toBe(
      'broken'
    );
    expect(parsePing('pong')).toBe('unknown');
  });

  test('login flows', () => {
    expect(
      parseLoginFlows(
        'Please specify a login flow, e.g. `login qr`.\n\n* `qr` - Scan a QR code\n* `phone` - Pair with a code'
      )
    ).toEqual([
      { id: 'qr', description: 'Scan a QR code' },
      { id: 'phone', description: 'Pair with a code' },
    ]);
  });
});

describe('Discord servers', () => {
  const STATUS =
    '<p>List of guilds:</p><ul><li><img data-mx-emoticon height="24" src="mxc://x/y" alt=""> Zobel-Fans (<code>112233445566</code>) - never bridge messages</li>' +
    '<li>Gaming &amp; Co (<code>998877665544</code>) - bridge all messages and create portals on first message</li></ul>';

  test('reads the servers and how they are bridged', () => {
    expect(parseGuilds(replyText(STATUS))).toEqual([
      { id: '112233445566', name: 'Zobel-Fans', mode: 'nothing' },
      { id: '998877665544', name: 'Gaming & Co', mode: 'create-on-message' },
    ]);
    expect(parseGuilds('No guilds found')).toEqual([]);
    expect(parseGuilds("You're not logged in")).toBeNull();
  });

  test('the commands from one mode to another', () => {
    expect(guildModeCommands('1', 'nothing', 'everything')).toEqual(['guilds bridge 1 --entire']);
    expect(guildModeCommands('1', 'nothing', 'create-on-message')).toEqual(['guilds bridge 1']);
    expect(guildModeCommands('1', 'nothing', 'if-portal-exists')).toEqual([
      'guilds bridge 1',
      'guilds bridging-mode 1 if-portal-exists',
    ]);
    expect(guildModeCommands('1', 'everything', 'nothing')).toEqual(['guilds unbridge 1']);
    expect(guildModeCommands('1', 'create-on-message', 'everything')).toEqual([
      'guilds bridging-mode 1 everything',
    ]);
    expect(guildModeCommands('1', 'everything', 'everything')).toEqual([]);
  });
});
