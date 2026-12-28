<script lang="ts">
  import { untrack } from 'svelte';
  import type { RoomListItemView, TimelineItemView } from '#src/generated/protocol';
  import RecapDialog from './RecapDialog.svelte';
  import { dividerMarker } from './summary.js';

  let {
    room,
    items,
    marker,
    onJump,
  }: {
    room: RoomListItemView;
    items: readonly TimelineItemView[];
    marker: string | null;
    onJump: (eventId: string) => void;
  } = $props();

  // Mounted once per room, before it sends its first read receipt. Keep the
  // same boundary for both menus when resizing the window or folding a phone.
  const unread = untrack(() => room.unread);
  let initialMarker = $state<string | null>(null);
  let open = $state(false);

  $effect.pre(() => {
    if (initialMarker || !items.length) return;
    const boundary = marker ?? (unread ? dividerMarker(items) : null);
    if (boundary) initialMarker = boundary;
  });

  export function show() {
    open = true;
  }
</script>

{#if open}
  <RecapDialog
    roomId={room.room_id}
    name={room.display_name}
    {items}
    marker={initialMarker}
    unread={Math.max(unread, room.unread)}
    {onJump}
    onClose={() => (open = false)}
  />
{/if}
