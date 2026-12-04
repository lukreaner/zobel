/**
 * Finds the bridge bots of the reader's account, for Settings → Bots and the page `/bots`:
 * - the bots that the bridge state of bridged chats names (`m.bridge`, field `bridgebot`), read
 *   from a few chats of each network the room list marks as bridged;
 * - the other side of direct chats with one person whose ID is that of a known bridge's bot,
 *   such as `@discordbot:example.org`;
 * - bots added by hand by their Matrix ID.
 * A direct chat with the bot alone is where its commands go (its "management room").
 */
import type { RoomListItemView } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { isRecord } from '#lib/guards.js';

import { knownBridge, localpartOf, type KnownBridge } from './catalog.js';

export interface BridgeBot {
  userId: string;
  /** The network's name, from the bridge state, the known bridge or the bot's profile. */
  name: string;
  avatar: string | null;
  /** `protocol.id` of its bridge state. */
  protocol: string | null;
  bridge: KnownBridge | null;
  /** The direct chat with the bot alone, joined, if there is one. */
  roomId: string | null;
  /** How many chats it bridges. */
  chats: number;
  /** Added by hand. */
  manual: boolean;
}

const BRIDGE_EVENTS = ['m.bridge', 'uk.half-shot.bridge'] as const;
/** Bridged chats read per network until one names its bot. */
const ROOMS_PER_NETWORK = 3;

interface StateFinding {
  bot: string;
  protocol: string | null;
  network: string | null;
  avatar: string | null;
}

/** The bot, network and picture a bridge state event names. */
export function bridgeStateOf(event: unknown): StateFinding | null {
  if (!isRecord(event) || !isRecord(event.content)) return null;
  const { bridgebot, protocol } = event.content;
  if (typeof bridgebot !== 'string' || !bridgebot.startsWith('@')) return null;
  const info = isRecord(protocol) ? protocol : {};
  return {
    bot: bridgebot,
    protocol: typeof info.id === 'string' ? info.id : null,
    network: typeof info.displayname === 'string' ? info.displayname : null,
    avatar: typeof info.avatar_url === 'string' ? info.avatar_url : null,
  };
}

/** The direct chat with this user alone, a joined one first. */
export function directChatWith(rooms: readonly RoomListItemView[], userId: string): string | null {
  const chats = rooms.filter(
    (room) =>
      room.is_direct &&
      room.direct_targets.length === 1 &&
      room.direct_targets[0] === userId &&
      room.state !== 'left' &&
      room.state !== 'banned'
  );
  return (chats.find((room) => room.state === 'joined') ?? chats.at(0))?.room_id ?? null;
}

/** Whether a user ID looks like a known bridge's bot. */
export function looksLikeBridgeBot(userId: string): boolean {
  return knownBridge(userId) !== null;
}

export async function findBridgeBots(
  core: CoreClient,
  rooms: readonly RoomListItemView[],
  manual: readonly string[]
): Promise<BridgeBot[]> {
  const found = new Map<string, BridgeBot>();
  const add = (userId: string, finding: Partial<BridgeBot>): BridgeBot => {
    const known = found.get(userId);
    if (known) {
      known.protocol ??= finding.protocol ?? null;
      known.avatar ??= finding.avatar ?? null;
      if (finding.manual) known.manual = true;
      return known;
    }
    const bridge = knownBridge(userId, finding.protocol);
    const bot: BridgeBot = {
      userId,
      name: finding.name ?? bridge?.name ?? localpartOf(userId),
      avatar: finding.avatar ?? null,
      protocol: finding.protocol ?? null,
      bridge,
      roomId: directChatWith(rooms, userId),
      chats: 0,
      manual: finding.manual ?? false,
    };
    found.set(userId, bot);
    return bot;
  };

  // Bridged chats, grouped by network: a few of each are asked who their bot is.
  const networks = new Map<string, RoomListItemView[]>();
  for (const room of rooms) {
    if (!room.bridge || room.state !== 'joined') continue;
    const group = networks.get(room.bridge.network) ?? [];
    group.push(room);
    networks.set(room.bridge.network, group);
  }
  await Promise.all(
    [...networks.values()].map(async (group) => {
      for (const room of group.slice(0, ROOMS_PER_NETWORK)) {
        const events = await Promise.all(
          BRIDGE_EVENTS.map((event_type) =>
            core.rpc.room_state
              .eventsRaw({ room_id: room.room_id, event_type, state_key: null })
              .catch(() => [] as unknown[])
          )
        );
        const finding = events
          .flat()
          .map(bridgeStateOf)
          .find((state) => state !== null);
        if (!finding) continue;
        const bot = add(finding.bot, {
          protocol: finding.protocol,
          name: finding.network ?? room.bridge?.network,
          avatar: finding.avatar ?? room.bridge?.avatar_url ?? null,
        });
        bot.chats += group.length;
        return;
      }
    })
  );

  // Direct chats with a known bridge's bot.
  for (const room of rooms) {
    if (!room.is_direct || room.direct_targets.length !== 1) continue;
    if (room.state === 'left' || room.state === 'banned') continue;
    const [userId] = room.direct_targets;
    if (looksLikeBridgeBot(userId))
      add(userId, { avatar: room.display_avatar_url, name: undefined });
  }

  for (const userId of manual) add(userId, { manual: true });

  return [...found.values()].sort((left, right) => left.name.localeCompare(right.name));
}
