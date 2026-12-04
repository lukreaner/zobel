/**
 * The bridges Zobel knows by name: mautrix's bridges and a few others. A bot is matched by the
 * network its bridge state names (`m.bridge` → `protocol.id`) or by the localpart of its Matrix
 * ID, which the bridges' default configurations use. A bot that matches none is still listed
 * when a chat's bridge state names it; it just gets the generic page.
 */

/**
 * How a bridge's commands work:
 * - `megabridge`: mautrix's bridges on `bridgev2` (WhatsApp, Signal, Meta, Google Messages, …):
 *   `login [flow]`, `list-logins`, `logout <login ID>`.
 * - `discord`: mautrix-discord, which is still on the older framework: `login`/`login-qr`,
 *   `ping`, `logout`, and `guilds` to choose the Discord servers it bridges.
 * - `legacy`: older mautrix bridges (Telegram in Python, for one): `login`, `ping`, `logout`.
 */
export type BridgeKind = 'megabridge' | 'discord' | 'legacy';

export interface KnownBridge {
  id: string;
  name: string;
  /** `protocol.id` values of its `m.bridge` state. */
  protocols: readonly string[];
  /** Localparts of its bot in the default configuration. */
  bots: readonly string[];
  /** The command prefix of its default configuration, for rooms other than the bot's chat. */
  prefix: string;
  kind: BridgeKind;
}

export const KNOWN_BRIDGES: readonly KnownBridge[] = [
  {
    id: 'discord',
    name: 'Discord',
    protocols: ['discord', 'discordgo'],
    bots: ['discordbot'],
    prefix: '!discord',
    kind: 'discord',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    protocols: ['whatsapp'],
    bots: ['whatsappbot'],
    prefix: '!wa',
    kind: 'megabridge',
  },
  {
    id: 'signal',
    name: 'Signal',
    protocols: ['signal'],
    bots: ['signalbot'],
    prefix: '!signal',
    kind: 'megabridge',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    protocols: ['telegram'],
    bots: ['telegrambot'],
    prefix: '!tg',
    kind: 'legacy',
  },
  {
    id: 'meta',
    name: 'Meta (Instagram, Messenger)',
    protocols: ['instagram', 'facebook', 'messenger', 'meta'],
    bots: ['metabot', 'instagrambot', 'facebookbot', 'messengerbot'],
    prefix: '!meta',
    kind: 'megabridge',
  },
  {
    id: 'gmessages',
    name: 'Google Messages',
    protocols: ['gmessages', 'googlemessages'],
    bots: ['gmessagesbot'],
    prefix: '!gm',
    kind: 'megabridge',
  },
  {
    id: 'gvoice',
    name: 'Google Voice',
    protocols: ['gvoice', 'googlevoice'],
    bots: ['gvoicebot'],
    prefix: '!gv',
    kind: 'megabridge',
  },
  {
    id: 'slack',
    name: 'Slack',
    protocols: ['slack', 'slackgo'],
    bots: ['slackbot'],
    prefix: '!slack',
    kind: 'megabridge',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    protocols: ['linkedin'],
    bots: ['linkedinbot'],
    prefix: '!linkedin',
    kind: 'megabridge',
  },
  {
    id: 'twitter',
    name: 'X (Twitter)',
    protocols: ['twitter'],
    bots: ['twitterbot'],
    prefix: '!tw',
    kind: 'megabridge',
  },
  {
    id: 'bluesky',
    name: 'Bluesky',
    protocols: ['bluesky', 'bsky'],
    bots: ['blueskybot', 'bskybot'],
    prefix: '!bsky',
    kind: 'megabridge',
  },
  {
    id: 'imessage',
    name: 'iMessage',
    protocols: ['imessage', 'imessagego'],
    bots: ['imessagebot'],
    prefix: '!im',
    kind: 'megabridge',
  },
  {
    id: 'irc',
    name: 'IRC',
    protocols: ['irc', 'heisenbridge'],
    bots: ['heisenbridge', 'ircbot'],
    prefix: '!irc',
    kind: 'legacy',
  },
];

export function localpartOf(userId: string): string {
  return userId.slice(1).split(':')[0]?.toLowerCase() ?? '';
}

/** The known bridge a bot belongs to, by its bridge state's network or its own ID. */
export function knownBridge(userId: string, protocol?: string | null): KnownBridge | null {
  const network = protocol?.toLowerCase();
  if (network) {
    const byNetwork = KNOWN_BRIDGES.find((bridge) => bridge.protocols.includes(network));
    if (byNetwork) return byNetwork;
  }
  const localpart = localpartOf(userId);
  return KNOWN_BRIDGES.find((bridge) => bridge.bots.includes(localpart)) ?? null;
}
