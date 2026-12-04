/**
 * Reads what a bridge's bot answers to its commands, and builds the commands the bot pages send.
 * Bridges have no structured interface for clients (they do not publish MSC4391 command
 * descriptions), so this reads the text mautrix's bridges write: `help`, `list-logins`,
 * `ping`, the list of login flows and mautrix-discord's `guilds status`. Where a reply does not
 * look as expected, the pages still show it as the bot wrote it.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[\da-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X'))
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/**
 * A message's HTML as the Markdown the bot wrote it in, more or less: headings as `####`, bold
 * as `**`, code as backticks, list items as `* `, one line per line break.
 */
export function replyText(html: string): string {
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<h[1-6][^>]*>/gi, '\n#### ')
    .replace(/<\/(?:p|li|h[1-6]|div|pre|ul|ol|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '* ')
    .replace(/<\/?(?:strong|b)(?:\s[^>]*)?>/gi, '**')
    .replace(/<\/?code(?:\s[^>]*)?>/gi, '`')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ── help ──────────────────────────────────────────────────────────────────────────────────

/** One parameter of a command, from the arguments line `help` shows. */
export type ArgSpec =
  | { kind: 'text'; label: string; required: boolean }
  | { kind: 'choice'; label: string; required: boolean; options: string[] }
  | { kind: 'flag'; flag: string; required: boolean }
  | { kind: 'option'; flag: string; label: string; required: boolean }
  /** Whatever the line means, as one free field: the rest of the command. */
  | { kind: 'rest'; label: string; required: boolean };

export interface HelpCommand {
  name: string;
  args: string;
  description: string;
  params: ArgSpec[];
}

export interface HelpSection {
  name: string;
  commands: HelpCommand[];
}

export interface Help {
  sections: HelpSection[];
  /** The prefix the bot asks for outside its management room, such as `!wa`. */
  prefix: string | null;
  /** Whether the bot said this is its management room, if it said either. */
  managementRoom: boolean | null;
}

const COMMAND_LINE = /^\s*(?:[*-]\s+)?\*\*([a-z0-9][\w-]*)\*\*\s*(.*?)\s+[-–]\s+(.+)$/i;

/** Reads the reply to `help`; `null` when it is no list of commands. */
export function parseHelp(text: string): Help | null {
  const sections: HelpSection[] = [];
  let current: HelpSection | null = null;
  for (const line of text.split('\n')) {
    const heading = /^\s*#{1,6}\s*(.+?)\s*$/.exec(line);
    if (heading) {
      current = { name: heading[1].replaceAll('**', ''), commands: [] };
      sections.push(current);
      continue;
    }
    const command = COMMAND_LINE.exec(line);
    if (!command) continue;
    if (!current) {
      current = { name: '', commands: [] };
      sections.push(current);
    }
    const args = command[2].trim();
    current.commands.push({
      name: command[1].toLowerCase(),
      args,
      description: command[3].trim(),
      params: parseArgs(args),
    });
  }
  const filled = sections.filter((section) => section.commands.length > 0);
  if (filled.length === 0) return null;
  const prefix = /prefix(?:ing|ed)?\s+commands\s+with\s+`([^`]+)`/i.exec(text)?.[1] ?? null;
  const managementRoom = /this is your management room/i.test(text)
    ? true
    : /not your management room|this is a portal room/i.test(text)
      ? false
      : null;
  return { sections: filled, prefix, managementRoom };
}

function clean(text: string): string {
  return text.replace(/[​_]/g, '').trim();
}

/** Splits an arguments line into its bracketed groups; `null` where text lies between them. */
function groups(args: string): { inner: string; required: boolean }[] | null {
  const found: { inner: string; required: boolean }[] = [];
  let depth = 0;
  let start = -1;
  let open = '';
  for (let index = 0; index < args.length; index += 1) {
    const char = args[index];
    if (char === '<' || char === '[') {
      if (depth === 0) {
        start = index;
        open = char;
      }
      depth += 1;
    } else if (char === '>' || char === ']') {
      depth -= 1;
      if (depth < 0) return null;
      if (depth === 0) found.push({ inner: args.slice(start + 1, index), required: open === '<' });
    } else if (depth === 0 && !/[\s​]/.test(char)) {
      return null;
    }
  }
  return depth === 0 ? found : null;
}

/** The parameters of an arguments line such as `<_login ID_> [_flow ID_] [--entire]`. */
export function parseArgs(args: string): ArgSpec[] {
  if (args.trim() === '') return [];
  const found = groups(args);
  if (!found) return [{ kind: 'rest', label: clean(args), required: false }];
  return found.map(({ inner, required }): ArgSpec => {
    // `[<--name NAME>]`: an optional option, written with brackets of both kinds.
    const text = clean(inner).replace(/^<(.+)>$/, '$1');
    if (text === '...' || text === '…') return { kind: 'rest', label: '…', required };
    const flag = /^(--[\w-]+)(?:\[=[^\]]*\])?$/.exec(text);
    if (flag) return { kind: 'flag', flag: flag[1], required };
    const option = /^(--[\w-]+)\s+(.+)$/.exec(text);
    if (option) return { kind: 'option', flag: option[1], label: option[2], required };
    if (/^[\w-]+(?:\/[\w-]+)+$/.test(text))
      return { kind: 'choice', label: text, required, options: text.split('/') };
    return { kind: 'text', label: text, required };
  });
}

export type ArgValue = string | boolean | undefined;

/**
 * The command line for a command and the values of its form, in the order of its parameters.
 * Empty optional values are left out; values are not quoted, as the bridges split on spaces.
 */
export function buildCommand(
  name: string,
  params: readonly ArgSpec[],
  values: readonly ArgValue[]
): string {
  const parts = [name];
  params.forEach((param, index) => {
    const value = values[index];
    if (param.kind === 'flag') {
      if (value === true) parts.push(param.flag);
      return;
    }
    const text = typeof value === 'string' ? value.trim() : '';
    if (text === '') return;
    parts.push(param.kind === 'option' ? `${param.flag} ${text}` : text);
  });
  return parts.join(' ');
}

/** Whether every required field of a command's form is filled. */
export function formComplete(params: readonly ArgSpec[], values: readonly ArgValue[]): boolean {
  return params.every((param, index) => {
    if (!param.required || param.kind === 'flag') return true;
    const value = values[index];
    return typeof value === 'string' && value.trim() !== '';
  });
}

// ── logins ────────────────────────────────────────────────────────────────────────────────

export type LoginState = 'in' | 'out' | 'broken' | 'unknown';

export interface BridgeLogin {
  id: string;
  name: string;
  /** The bridge state, such as `CONNECTED`, `TRANSIENT_DISCONNECT` or `BAD_CREDENTIALS`. */
  state: string;
}

const NOT_LOGGED_IN = /(?:not|n't) logged in|not logged into/i;

/** Reads `list-logins` of a bridge on `bridgev2`. */
export function parseLogins(text: string): BridgeLogin[] | null {
  if (NOT_LOGGED_IN.test(text)) return [];
  const logins: BridgeLogin[] = [];
  for (const line of text.split('\n')) {
    const login = /`([^`]+)`\s*\(([^)]*)\)\s*[-–]\s*`?([A-Z_]+)`?/.exec(line);
    if (login) logins.push({ id: login[1], name: login[2].trim(), state: login[3] });
  }
  return logins.length > 0 ? logins : null;
}

/** Whether a bridge state means the login works. */
export function loginWorks(state: string): boolean {
  return state === 'CONNECTED' || state === 'BACKFILLING' || state === 'CONNECTING';
}

/** Reads `ping` of mautrix-discord and the older bridges. */
export function parsePing(text: string): LoginState {
  if (/connection seems to be dead|not connected|token stored/i.test(text)) return 'broken';
  if (NOT_LOGGED_IN.test(text)) return 'out';
  if (/logged in|connected/i.test(text)) return 'in';
  return 'unknown';
}

export interface LoginFlow {
  id: string;
  description: string;
}

/** Reads the login flows a bridge offers when `login` needs one chosen. */
export function parseLoginFlows(text: string): LoginFlow[] {
  const flows: LoginFlow[] = [];
  for (const line of text.split('\n')) {
    const flow = /^\s*[*-]\s+`([\w-]+)`\s*[-–]\s*(.+)$/.exec(line);
    if (flow) flows.push({ id: flow[1], description: flow[2].trim() });
  }
  return flows;
}

// ── Discord servers ───────────────────────────────────────────────────────────────────────

/** mautrix-discord's bridging modes of a server, from bridging nothing to everything. */
export const GUILD_MODES = [
  'nothing',
  'if-portal-exists',
  'create-on-message',
  'everything',
] as const;
export type GuildMode = (typeof GUILD_MODES)[number];

/** What `guilds status` writes for each mode (`GuildBridgingMode.Description`). */
const GUILD_MODE_TEXT: [RegExp, GuildMode][] = [
  [/never bridge/i, 'nothing'],
  [/existing portals/i, 'if-portal-exists'],
  [/on first message|on demand/i, 'create-on-message'],
  [/proactively|create all/i, 'everything'],
];

export interface DiscordServer {
  id: string;
  name: string;
  mode: GuildMode | null;
}

/** Reads mautrix-discord's `guilds status`; `null` when the reply is no list of servers. */
export function parseGuilds(text: string): DiscordServer[] | null {
  if (/no guilds found/i.test(text)) return [];
  const servers: DiscordServer[] = [];
  for (const line of text.split('\n')) {
    const server = /^\s*(?:[*•-]\s+)?(.+?)\s*\(`?(\d{5,})`?\)\s*[-–]\s*(.+)$/.exec(line);
    if (!server) continue;
    const mode = GUILD_MODE_TEXT.find(([pattern]) => pattern.test(server[3]))?.[1] ?? null;
    servers.push({ id: server[2], name: server[1].trim(), mode });
  }
  return servers.length > 0 ? servers : null;
}

/**
 * The commands that take a Discord server from one mode to another. Bridging it at all is
 * `guilds bridge`, which starts at `create-on-message` (`everything` with `--entire`);
 * `guilds unbridge` stops it and deletes its rooms.
 */
export function guildModeCommands(id: string, from: GuildMode | null, to: GuildMode): string[] {
  if (from === to) return [];
  if (to === 'nothing') return [`guilds unbridge ${id}`];
  if (from === 'nothing' || from === null) {
    if (to === 'everything') return [`guilds bridge ${id} --entire`];
    if (to === 'create-on-message') return [`guilds bridge ${id}`];
    return [`guilds bridge ${id}`, `guilds bridging-mode ${id} ${to}`];
  }
  return [`guilds bridging-mode ${id} ${to}`];
}
