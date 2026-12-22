<!--
  Above the message field of a joined chat: the network a message goes over, the one open now
  marked. A tap writes over another.
-->
<script lang="ts">
  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import { networkName } from '#lib/zobel/people/network.js';

  import type { PersonChat } from './person-chat.svelte.js';
  import { switchNetwork } from './switch-network.svelte.js';

  let { person, roomId }: { person: PersonChat; roomId: string } = $props();

  const core = useCoreClient();
  const rooms = useRoomList();
  let chats = $derived(person.chats);
  /** Two chats on one network are told apart by their names. */
  let twice = $derived(
    chats.map(networkName).filter((network, index, all) => all.indexOf(network) !== index)
  );
</script>

{#if chats.length > 1}
  <div class="zobel-networks" role="group" aria-label={i18n.t('zobel.people.writeVia')}>
    {#each chats as room (room.room_id)}
      {@const network = networkName(room)}
      {@const current = room.room_id === roomId}
      <button
        type="button"
        class={{ current }}
        aria-pressed={current}
        onclick={() => {
          if (!current) void switchNetwork(core, rooms, room.room_id);
        }}
      >
        {#if room.bridge?.avatar_url}
          <Avatar src={room.bridge.avatar_url} name={network} size="tiny" />
        {/if}
        <span>{twice.includes(network) ? `${network} · ${room.display_name}` : network}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .zobel-networks {
    display: flex;
    gap: var(--space-150);
    overflow-x: auto;
    padding: var(--space-100) var(--page-gutter);
    position: relative;
    scrollbar-width: none;
    z-index: 1;
  }

  button {
    align-items: center;
    background: var(--surface-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-pill);
    color: var(--surface-var-on-container);
    cursor: pointer;
    display: inline-flex;
    flex: none;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-100);
    max-width: 16rem;
    min-height: var(--control-height-small);
    padding: 0 var(--space-300);
  }

  button:hover {
    background: var(--surface-container-hover);
  }

  button.current {
    background: var(--primary-container);
    border-color: transparent;
    color: var(--primary-on-container);
    font-weight: var(--font-weight-600);
  }

  button:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
