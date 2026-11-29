import { page } from '$app/state';

import type { TimelineItemView } from '#src/generated/protocol';

import { useCoreClient } from '#lib/core/context.js';
import { isRecord } from '#lib/guards.js';
import { findRoomByPathId, useRoomList } from '#lib/rooms/room-list.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

/** The state events a bridge describes itself with, the current name first. */
const BRIDGE_EVENTS = ['m.bridge', 'uk.half-shot.bridge'] as const;

const NONE: readonly string[] = [];

/** The accounts whose messages the open chat leaves out. */
let hidden = $state.raw(NONE);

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
  return item.sender !== null && hidden.includes(item.sender);
}

/**
 * Keeps track of whose messages the open chat hides while "Hide what bridges write themselves"
 * (Settings → Timeline) is on: the bots of a chat that is bridged from another network. Call it
 * while a component inside the signed-in app starts.
 */
export function trackBridgeBots(): void {
  const core = useCoreClient();
  const roomList = useRoomList();
  const bridged = $derived.by(() => {
    if (!preferences.hideBridgeMessages) return null;
    const room = findRoomByPathId(roomList.rooms, page.params.roomId);
    return room?.bridge ? room.room_id : null;
  });

  $effect(() => {
    const room_id = bridged;
    if (room_id === null) {
      hidden = NONE;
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
        if (current) hidden = bridgeBotsOf(events.flat());
      },
      (error: unknown) => {
        console.debug('[zobel] the bridges of the chat are unknown', error);
        if (current) hidden = NONE;
      }
    );
    return () => {
      current = false;
    };
  });
}
