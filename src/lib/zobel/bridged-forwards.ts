/**
 * Forwards into chats bridged from another network (WhatsApp, Signal, Discord …) without
 * Matrix's header. Sable's forward puts a bold "Forwarded from @someone:server - view original
 * message" with a link above the message and quotes the message below it, for Matrix clients
 * that do not read a forward's metadata. A bridge passes that on as it is, so on the other
 * network the message arrives under a line with a Matrix ID and a matrix.to link, in a quote.
 * With "Clean forwards to bridged chats" (Settings → Composer) the core sends the message's own
 * text there instead (`crates/sable-core/src/zobel_forward.rs`).
 */
import type { RoomList } from '#lib/rooms/room-list.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

/** Whether a forward into this chat leaves out the header: on, and the chat has a bridge. */
export function forwardsCleanly(roomList: Pick<RoomList, 'byId'>, toRoomId: string): boolean {
  return preferences.cleanBridgedForwards && Boolean(roomList.byId(toRoomId)?.bridge);
}

/** What `rpc.messages.forward` gets in addition, for the chat a message is forwarded to. */
export function bridgedForwardParams(
  roomList: Pick<RoomList, 'byId'>,
  toRoomId: string
): { zobel_plain?: true } {
  return forwardsCleanly(roomList, toRoomId) ? { zobel_plain: true } : {};
}
