/**
 * Choices made for a whole space, which its chats follow unless they have one of their own: "Mark
 * chats as read by hand" and link previews, for example for every chat of a space a Discord
 * bridge fills, where reading a chat says nothing to anyone.
 *
 * Kept with the per-chat choices of each (`manual-read-receipts.svelte.ts`,
 * `room-link-previews.svelte.ts`), by the space's room ID. Which spaces hold a chat the room
 * list knows; `trackChatLook()` hands it over here.
 */
import type { RoomSpacesLookup } from '#lib/rooms/spaces.js';

let lookup: RoomSpacesLookup = () => undefined;

/** Tells the choices which spaces hold a chat. */
export function provideRoomSpaces(roomSpaces: RoomSpacesLookup): void {
  lookup = roomSpaces;
}

/**
 * The choice of the nearest space above the chat that has one, or null. Reactive where the
 * room list is, as `lookup` reads it.
 */
export function choiceOfSpaces<T>(
  roomId: string | null | undefined,
  choiceOf: (spaceId: string) => T | null | undefined
): T | null {
  if (!roomId) return null;
  for (const level of lookup(roomId)?.levels ?? []) {
    for (const spaceId of level) {
      const choice = choiceOf(spaceId);
      if (choice !== null && choice !== undefined) return choice;
    }
  }
  return null;
}
