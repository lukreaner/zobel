import type { RoomListItemView } from '#src/generated/protocol';
import { preferences } from '#lib/settings/preferences.svelte.js';

/**
 * Setting "Discord servers as spaces": a Discord server that mautrix-discord bridges is a space
 * of its own in the bar of spaces and in the list menu, like a space of Matrix.
 *
 * The bridge makes a space for each server and files it under the one space it makes for your
 * Discord account ("Discord"). The bar shows only spaces that are in no other space, so the
 * servers showed up only inside that one. It also makes a space for each category of a server
 * ("Voice channels", "News" …), inside the server's space, and puts the channels into those.
 * Servers and categories alike say in their `m.bridge` state that Discord is their network; the
 * account's own spaces, "Discord" and its "Direct Messages", say nothing. So a server is a space
 * that Discord bridges and that is in no other space Discord bridges.
 */
export function discordBridged(room: RoomListItemView): boolean {
  return /\bdiscord\b/i.test(room.bridge?.network ?? '');
}

function discordSpaces(rooms: readonly RoomListItemView[]): RoomListItemView[] {
  return rooms.filter(
    (room) => room.room_kind === 'space' && room.state === 'joined' && discordBridged(room)
  );
}

/** The rooms that a space Discord bridges lists: its categories and channels. */
function inDiscordSpaces(spaces: readonly RoomListItemView[]): Set<string> {
  return new Set(spaces.flatMap((space) => space.space_children.map((child) => child.room_id)));
}

/**
 * The Discord servers among `spaces` that stand in the bar even though they are inside another
 * space, while the setting is on.
 */
export function standingServers(spaces: readonly RoomListItemView[]): ReadonlySet<string> {
  if (!preferences.discordServersAsSpaces) return new Set();
  const bridged = discordSpaces(spaces);
  const inside = inDiscordSpaces(bridged);
  return new Set(
    bridged.filter((space) => !inside.has(space.room_id)).map((space) => space.room_id)
  );
}

/** What a room was given its server's picture from, so the same room keeps the same object. */
const pictured = new WeakMap<RoomListItemView, { from: string; room: RoomListItemView }>();

/** How deep a server's picture is handed on: server, category, channel, and one more. */
const PICTURE_DEPTH = 4;

/**
 * The rooms, with each category and channel of a Discord server that has no picture of its own
 * showing the server's picture, as Discord does. mautrix-discord gives the server's space the
 * server's icon but leaves its categories and channels without one, so they showed a letter.
 */
export function withServerPictures(rooms: RoomListItemView[]): RoomListItemView[] {
  const bridged = discordSpaces(rooms);
  if (bridged.length === 0) return rooms;
  const byId = new Map(bridged.map((space) => [space.room_id, space]));
  const pictures = new Map<string, string>();
  const handOn = (space: RoomListItemView, picture: string, depth: number): void => {
    for (const child of space.space_children) {
      if (pictures.has(child.room_id)) continue;
      pictures.set(child.room_id, picture);
      const category = byId.get(child.room_id);
      if (category && !category.display_avatar_url && depth < PICTURE_DEPTH)
        handOn(category, picture, depth + 1);
    }
  };
  for (const space of bridged) {
    if (space.display_avatar_url) handOn(space, space.display_avatar_url, 1);
  }
  if (pictures.size === 0) return rooms;
  let changed = false;
  const shown = rooms.map((room) => {
    const picture = pictures.get(room.room_id);
    if (!picture || room.display_avatar_url || !discordBridged(room)) return room;
    changed = true;
    const before = pictured.get(room);
    if (before?.from === picture) return before.room;
    const next = { ...room, display_avatar_url: picture };
    pictured.set(room, { from: picture, room: next });
    return next;
  });
  return changed ? shown : rooms;
}
