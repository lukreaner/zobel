import type { GroupMemberView, RoomListItemView } from '#src/generated/protocol';

import { preferences } from '#lib/settings/preferences.svelte.js';

type Room = Pick<RoomListItemView, 'group_members' | 'is_direct' | 'room_kind'>;

const NOBODY: GroupMemberView[] = [];

/**
 * The people a chat without a picture shows in its place. Zobel's core names them for every
 * chat (`crates/sable-core/src/view/zobel_faces.rs`), Sable's only for a direct chat of several.
 * The messenger look draws them all; Sable's own look keeps the room symbols it is built around.
 */
export function facesOf(room: Room | null | undefined): GroupMemberView[] {
  if (!room) return NOBODY;
  return room.is_direct || preferences.chatLook === 'messenger' ? room.group_members : NOBODY;
}

/**
 * Whether a chat without a picture still gets a round one in the messenger look: its people, or
 * the first letter of its name where nobody is known. Sable shows the symbol of the kind of room
 * there, which stays for the kinds it tells apart (voice rooms, forums, spaces).
 */
export function hasFace(room: Room | null | undefined): boolean {
  return preferences.chatLook === 'messenger' && room?.room_kind === 'text';
}

/** The picture of the one other person in a chat without a picture of its own. */
export function soleFace(room: Room | null | undefined): GroupMemberView | null {
  const faces = facesOf(room);
  return faces.length === 1 ? (faces[0] ?? null) : null;
}
