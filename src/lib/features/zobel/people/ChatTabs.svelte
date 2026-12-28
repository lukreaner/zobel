<script lang="ts">
  import PlusIcon from 'phosphor-svelte/lib/PlusIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';
  import ShareFatIcon from 'phosphor-svelte/lib/ShareFatIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { usePersonaStore } from '#lib/personas/personas.svelte.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { chatTabs, toggleTab } from '#lib/zobel/people/people.svelte.js';
  import { chatDrag, resetChatDrag } from '#lib/zobel/people/chat-drag.svelte.js';
  import { networkName } from '#lib/zobel/people/network.js';
  import { goToPage } from '../../room/room-navigation.js';
  import MessageForwardDialog from '../../room/messages/MessageForwardDialog.svelte';
  import { forwardToRooms } from '../../room/messages/message-selection.svelte.js';

  let { roomId }: { roomId: string } = $props();
  const rooms = useRoomList();
  const core = useCoreClient();
  const personas = usePersonaStore();
  let tabs = $derived(
    chatTabs().flatMap((id) => {
      const room = rooms.byId(id);
      return room?.state === 'joined' ? [room] : [];
    })
  );
  let pending = $derived(chatDrag.pending);
  let target = $derived(pending ? rooms.byId(pending.target) : undefined);

  $effect(() => {
    void core.session?.account_id;
    void roomId;
    return resetChatDrag;
  });

  function close(id: string): void {
    const index = tabs.findIndex((room) => room.room_id === id);
    const adjacent = tabs[index + 1] ?? tabs[index - 1];
    toggleTab(id);
    if (roomId === id && adjacent) goToPage(roomSectionPath(rooms.rooms, adjacent.room_id));
  }
</script>

{#if tabs.length}
  <nav aria-label={i18n.t('zobel.people.tabs')}>
    {#each tabs as room (room.room_id)}
      {const id = $derived(room.room_id)}
      {const label = $derived(room.display_name)}
      {const network = $derived(networkName(room))}
      <div
        class={['tab', { active: roomId === id, dropping: chatDrag.hover === id }]}
        data-chat-drop={id}
      >
        <button
          type="button"
          class="open"
          aria-current={roomId === id ? 'page' : undefined}
          title={`${label} · ${network}`}
          onclick={() => goToPage(roomSectionPath(rooms.rooms, id))}
        >
          <Avatar {id} src={room.display_avatar_url} name={label} size="tiny" decorative />
          <span>{label}</span>
          {#if room.unread > 0}<strong>{room.unread}</strong>{/if}
        </button>
        <IconButton
          label={i18n.t('zobel.people.closeTab', { name: label })}
          size="small"
          variant="ghost"
          onclick={() => close(id)}
        >
          <XIcon />
        </IconButton>
      </div>
    {/each}
    {#if !chatTabs().includes(roomId)}
      <IconButton
        label={i18n.t('zobel.people.openTab')}
        size="small"
        variant="ghost"
        onclick={() => toggleTab(roomId)}
      >
        <PlusIcon />
      </IconButton>
    {/if}
  </nav>
{/if}

{#if chatDrag.point}
  <div
    class="drag"
    aria-hidden="true"
    style:left={`${chatDrag.point.x}px`}
    style:top={`${chatDrag.point.y}px`}
  >
    <ShareFatIcon weight="fill" />
  </div>
{/if}

{#if pending && target?.state === 'joined'}
  <MessageForwardDialog
    bind:open={
      () => true,
      (open) => {
        if (!open) resetChatDrag();
      }
    }
    initialRoomId={target.room_id}
    title={i18n.t('zobel.people.confirmDrop', {
      name: target.display_name,
      network: networkName(target),
    })}
    metadataLocked={pending.forwarded}
    onForward={(toRoomIds, includeMetadata) => {
      const drop = chatDrag.pending;
      if (
        !drop ||
        target?.state !== 'joined' ||
        toRoomIds.length !== 1 ||
        toRoomIds[0] !== drop.target
      )
        return;
      void forwardToRooms(core.rpc, personas, rooms, {
        roomId: drop.roomId,
        eventId: drop.eventId,
        toRoomIds,
        includeMetadata,
      }).then(
        () => toasts.info(i18n.t('timeline.forwarded')),
        () => toasts.error(i18n.t('errors.actionFailed'))
      );
    }}
  />
{/if}

<style>
  nav {
    align-items: center;
    background: var(--surface-container);
    display: flex;
    flex: none;
    gap: var(--space-150);
    overflow-x: auto;
    padding: var(--space-100) var(--page-gutter);
    scrollbar-width: thin;
    z-index: 1;
  }

  .tab {
    align-items: center;
    border-radius: var(--radius);
    display: flex;
    flex: none;
    gap: var(--space-100);
    padding-inline: var(--space-200) var(--space-100);
  }

  .tab:hover {
    background: var(--surface-container-hover);
  }

  .tab.active,
  .tab.dropping {
    background: var(--primary-container);
    color: var(--primary-on-container);
  }

  .tab.dropping {
    box-shadow: inset 0 0 0 var(--focus-ring-width) var(--focus-ring);
  }

  .open {
    align-items: center;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-150);
    min-height: var(--control-height-small);
  }

  .open span {
    max-width: 10rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .open:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
  }

  .drag {
    align-items: center;
    background: var(--primary-main);
    border-radius: 50%;
    box-shadow: var(--shadow-float);
    color: var(--primary-on-main);
    display: flex;
    padding: var(--space-200);
    pointer-events: none;
    position: fixed;
    translate: -50% -150%;
    z-index: var(--layer-overlay);
  }
</style>
