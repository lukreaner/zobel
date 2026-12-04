import { page } from '$app/state';

import type { TimelineItemView } from '#src/generated/protocol';

import { useCoreClient } from '#lib/core/context.js';
import { isRecord } from '#lib/guards.js';
import { findRoomByPathId, useRoomList } from '#lib/rooms/room-list.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

/** The state events a bridge describes itself with, the current name first. */
const BRIDGE_EVENTS = ['m.bridge', 'uk.half-shot.bridge'] as const;

const NONE: readonly string[] = [];

/**
 * The bridge bots of the open chat, while "Hide what bridges write themselves" or "Hide when a
 * bridge's bot has read" is on.
 */
let bots = $state.raw(NONE);

/**
 * The accounts the bridges of a room speak through: `bridgebot` in each of its bridge state
 * events. That is the bot that reports "Successfully plumbed this room" or renames the chat, not
 * the people on the other network, who each have an account of their own.
 */
export function bridgeBotsOf(events: readonly unknown[]): string[] {
  const bots: string[] = [];
  for (const event of events) {
    if (!isRecord(event) || !isRecord(event.content)) continue;
    const bot = event.content.bridgebot;
    if (typeof bot === 'string' && bot.startsWith('@') && !bots.includes(bot)) bots.push(bot);
  }
  return bots;
}

/** Whether the open chat hides this message because a bridge's bot wrote it. */
export function fromBridgeBot(item: Pick<TimelineItemView, 'sender'>): boolean {
  return preferences.hideBridgeMessages && item.sender !== null && bots.includes(item.sender);
}

/**
 * Whether "Hide when a bridge's bot has read" (Settings → Timeline) leaves out this reader: many
 * bridges have their bot read a message once it has reached the other network, which put the
 * bot's face under nearly every message. The people on the other side read with accounts of
 * their own and stay.
 */
export function bridgeBotReader(userId: string): boolean {
  return preferences.hideBridgeReceipts && bots.includes(userId);
}

/** The item without the read receipts of the open chat's bridge bots, the same item if none. */
export function withoutBridgeReaders<
  Item extends Pick<TimelineItemView, 'read_by' | 'read_timestamps'>,
>(item: Item): Item {
  if (!item.read_by.some(bridgeBotReader)) return item;
  return {
    ...item,
    read_by: item.read_by.filter((reader) => !bridgeBotReader(reader)),
    read_timestamps: Object.fromEntries(
      Object.entries(item.read_timestamps).filter(([reader]) => !bridgeBotReader(reader))
    ),
  };
}

/**
 * Keeps track of the bots of the open chat while it is bridged from another network and
 * "Hide what bridges write themselves" or "Hide when a bridge's bot has read" (Settings →
 * Timeline) is on. Call it while a component inside the signed-in app starts.
 */
export function trackBridgeBots(): void {
  const core = useCoreClient();
  const roomList = useRoomList();
  const bridged = $derived.by(() => {
    if (!preferences.hideBridgeMessages && !preferences.hideBridgeReceipts) return null;
    const room = findRoomByPathId(roomList.rooms, page.params.roomId);
    return room?.bridge ? room.room_id : null;
  });

  $effect(() => {
    const room_id = bridged;
    if (room_id === null) {
      bots = NONE;
      return;
    }
    // What the last chat hid stays until this one's bots are known: it is mostly the same bot,
    // and its messages would otherwise show for a moment and then vanish.
    let current = true;
    Promise.all(
      BRIDGE_EVENTS.map((event_type) =>
        core.rpc.room_state.eventsRaw({ room_id, event_type, state_key: null })
      )
    ).then(
      (events) => {
        if (current) bots = bridgeBotsOf(events.flat());
      },
      (error: unknown) => {
        console.debug('[zobel] the bridges of the chat are unknown', error);
        if (current) bots = NONE;
      }
    );
    return () => {
      current = false;
    };
  });
}
