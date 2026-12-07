import type { RoomListItemView } from '#src/generated/protocol';
import { useRoomList } from '#lib/rooms/room-list.svelte.js';
import {
  layoutSpaceIds,
  mergeSpaces,
  orderedKnownSpaceIds,
  rememberSpaceIds,
  type SidebarItem,
} from '#lib/spaces/sidebar-layout.js';
import { useSpaceSidebar } from '#lib/spaces/sidebar-layout.svelte.js';

import { standingServers } from './discord-spaces.js';

export interface RailEntries {
  /** Spaces and folders of spaces, in the order Sable's bar of spaces shows them. */
  readonly entries: readonly SidebarItem[];
  /** The spaces those entries name. */
  readonly spaces: ReadonlyMap<string, RoomListItemView>;
}

function activeSpace(room: RoomListItemView): boolean {
  return room.room_kind === 'space' && room.state === 'joined' && !room.is_tombstoned;
}

/**
 * What Sable's bar of spaces shows below home, rooms and direct messages: every space that is
 * not inside another one (or is a Discord server, `discord-spaces.ts`), the ones pinned there,
 * and the folders they were put in, in the order they were arranged. Worked out as `SidebarNav.svelte` does it, so a list that stands in for the
 * bar shows the same. Call it while a component starts.
 */
export function railEntries(): RailEntries {
  const roomList = useRoomList();
  const sidebar = useSpaceSidebar();

  /* eslint-disable svelte/prefer-svelte-reactivity -- each set is built and read within one derivation */
  let known = $state.raw<string[]>([]);
  const joined = $derived(roomList.rooms.filter(activeSpace));
  const spaces = $derived.by(() => {
    const children = new Set(
      joined.flatMap((space) => space.space_children.map((child) => child.room_id))
    );
    const servers = standingServers(joined);
    const orphans = joined.filter(
      (space) => !children.has(space.room_id) || servers.has(space.room_id)
    );
    const stored = new Set(layoutSpaceIds(sidebar.items));
    const orphanIds = new Set(orphans.map((space) => space.room_id));
    const pinned = joined.filter(
      (space) => stored.has(space.room_id) && !orphanIds.has(space.room_id)
    );
    return [...orphans, ...pinned];
  });
  const spaceIds = $derived(spaces.map((space) => space.room_id));
  const entries = $derived(mergeSpaces(sidebar.items, orderedKnownSpaceIds(known, spaceIds)));
  const byId = $derived(new Map(spaces.map((space) => [space.room_id, space])));
  /* eslint-enable svelte/prefer-svelte-reactivity */

  // Spaces no one has placed keep the place they first had, as they do in the bar.
  $effect.pre(() => {
    const next = rememberSpaceIds(known, spaceIds);
    if (next.length !== known.length) known = next;
  });

  return {
    get entries() {
      return entries;
    },
    get spaces() {
      return byId;
    },
  };
}
