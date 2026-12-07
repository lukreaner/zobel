import type { RoomListItemView } from '#src/generated/protocol';
import { preferences } from '#lib/settings/preferences.svelte.js';

/**
 * Setting "Discord servers as spaces": a Discord server that mautrix-discord bridges is a space
 * of its own in the bar of spaces and in the list menu, like a space of Matrix.
 *
 * The bridge makes a space for each server and files it under the one space it makes for your
 * Discord account ("Discord"). The bar shows only spaces that are in no other space, so the
 * servers showed up only inside that one. A server's space says what it is in its `m.bridge`
 * state (network "Discord", the server as its channel); the account's own spaces, "Discord" and
 * its "Direct Messages", have none.
 */
export function discordServer(space: RoomListItemView): boolean {
  return /\bdiscord\b/i.test(space.bridge?.network ?? '');
}

/** Whether `space` stands in the bar even though it is inside another space. */
export function standsAsSpace(space: RoomListItemView): boolean {
  return preferences.discordServersAsSpaces && discordServer(space);
}

/** What a room was given its server's picture from, so the same room keeps the same object. */
const pictured = new WeakMap<RoomListItemView, { from: string; room: RoomListItemView }>();

/**
 * The rooms, with each channel of a Discord server that has no picture of its own showing the
 * server's picture, as Discord does. mautrix-discord gives the server's space the server's icon
 * but leaves its channels without one, so they showed only a letter.
 */
export function withServerPictures(rooms: RoomListItemView[]): RoomListItemView[] {
  const pictures = new Map<string, string>();
  for (const room of rooms) {
    if (room.room_kind !== 'space' || room.state !== 'joined' || !discordServer(room)) continue;
    const picture = room.display_avatar_url;
    if (!picture) continue;
    for (const child of room.space_children) {
      if (!pictures.has(child.room_id)) pictures.set(child.room_id, picture);
    }
  }
  if (pictures.size === 0) return rooms;
  let changed = false;
  const shown = rooms.map((room) => {
    const picture = pictures.get(room.room_id);
    if (!picture || room.display_avatar_url || room.room_kind === 'space' || !discordServer(room))
      return room;
    const before = pictured.get(room);
    if (before?.from === picture) {
      changed = true;
      return before.room;
    }
    const next = { ...room, display_avatar_url: picture };
    pictured.set(room, { from: picture, room: next });
    changed = true;
    return next;
  });
  return changed ? shown : rooms;
}
