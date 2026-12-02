import type { RoomListItemView } from '#src/generated/protocol';
import { resolve } from '$app/paths';

import { readJson, writeJson } from '#lib/platform/local-json.js';
import { findRoomByPathId, roomPathParam } from '#lib/rooms/room-list.svelte.js';
import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';

/**
 * Whether starting the app goes back into the chat that was open last, as Sable's setting
 * "Restore last viewed room" has it. Zobel only does that where the chat opens next to the list.
 * On a phone it would cover the list, so there the app starts with the list of chats.
 */
export function startsInLastChat(): boolean {
  return typeof window.matchMedia !== 'function' || matchesAppLayout();
}

/** A list of chats: home, rooms outside spaces, direct messages, or the rooms of one space. */
export type ChatList = { kind: 'home' | 'rooms' | 'direct' } | { kind: 'space'; spaceId: string };

const LIST_KEY_PREFIX = 'zobel-last-list:';

/** The list a page of the app belongs to, from its route; null for pages outside the lists. */
export function listOfRoute(routeId: string | null, spaceId: string | undefined): ChatList | null {
  if (routeId === null) return null;
  const [, group, section] = routeId.split('/');
  if (group !== '(app)') return null;
  if (section === 'home' || section === 'rooms' || section === 'direct') return { kind: section };
  if (section === 'space' && spaceId) return { kind: 'space', spaceId };
  return null;
}

function parseList(value: unknown): ChatList | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, spaceId } = value as { kind?: unknown; spaceId?: unknown };
  if (kind === 'home' || kind === 'rooms' || kind === 'direct') return { kind };
  if (kind === 'space' && typeof spaceId === 'string') return { kind, spaceId };
  return null;
}

export function rememberList(accountId: string, list: ChatList): void {
  writeJson(LIST_KEY_PREFIX + accountId, list, '[zobel] last list not saved');
}

export function lastList(accountId: string): ChatList | null {
  return readJson(LIST_KEY_PREFIX + accountId, parseList, null);
}

/**
 * Where the app starts when it goes back to the list that was open last (setting "Reopen the
 * last list"). Undefined while the rooms are not known yet and the list is a space's, which has
 * to be checked; null when there is no such list (any more), so the app starts as Sable does.
 */
export function lastListPath(
  list: ChatList | null,
  showHome: boolean,
  rooms: readonly RoomListItemView[],
  roomsReady: boolean
): string | null | undefined {
  if (list === null) return null;
  switch (list.kind) {
    case 'home':
      return showHome ? resolve('/(app)/home') : null;
    case 'rooms':
      return resolve('/(app)/rooms');
    case 'direct':
      return resolve('/(app)/direct');
    case 'space': {
      if (!roomsReady) return undefined;
      const space = findRoomByPathId(rooms, list.spaceId);
      if (!space || space.room_kind !== 'space' || space.state !== 'joined' || space.is_tombstoned)
        return null;
      return resolve('/(app)/space/[spaceId]', { spaceId: roomPathParam(space, rooms) });
    }
  }
}
