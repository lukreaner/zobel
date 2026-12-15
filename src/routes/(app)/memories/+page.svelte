<script lang="ts">
  import { useCoreClient } from '#lib/core/context.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { isArchived } from '#lib/zobel/chat-inbox.svelte.js';
  import TimeTravel from '#lib/zobel/memories/TimeTravel.svelte';

  const core = useCoreClient();
  const list = useRoomList();
</script>

{#if core.session}
  {#key core.session.account_id}
    <TimeTravel
      owner={core.session.user_id}
      rpc={core.rpc}
      rooms={list.rooms.filter((room) => room.is_direct && !isArchived(room))}
      active={() => core.session?.user_id}
    />
  {/key}
{/if}
