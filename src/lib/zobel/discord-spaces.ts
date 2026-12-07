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
