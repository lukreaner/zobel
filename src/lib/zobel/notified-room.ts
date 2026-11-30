import type { RoomListItemView, RoomSectionView } from '#src/generated/protocol';

import { HOME_SECTION, restoredRoomPath } from '#lib/rooms/last-room.js';
import { roomSectionPath } from '#lib/rooms/permalink.js';

/**
 * Where a chat opened from a notification is shown: in the list the reader uses, if it is in it.
 * Sable opens it in the chat's own list, a chat with one person under "Direct messages", which
 * then stayed the list on the screen for someone who reads everything under "Home".
 *
 * `listed` is the list the reader was in: `"home"`, a space's id, or null for any other.
 */
export function notifiedRoomPath(
  rooms: readonly RoomListItemView[],
  roomId: string,
  listed: string | null,
  showHome: boolean,
  section: (key: string) => RoomSectionView | undefined
): string {
  if (listed === null) return roomSectionPath(rooms, roomId);
  if (listed === HOME_SECTION) {
    const home = section(HOME_SECTION);
    const inHome =
      home === undefined || home.favourites.includes(roomId) || home.rooms.includes(roomId);
    if (!showHome || !inHome) return roomSectionPath(rooms, roomId);
  }
  // A space only keeps a chat that is in it; anything else goes to the chat's own list.
  return restoredRoomPath(
    rooms,
    roomId,
    listed,
    showHome,
    (spaceId) => section(spaceId)?.descendants ?? []
  );
}
