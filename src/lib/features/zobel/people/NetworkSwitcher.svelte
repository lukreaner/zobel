<!--
  Above the message field of a joined chat: the network a message goes over, the one open now
  marked. A tap writes over another.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import LinkBreakIcon from 'phosphor-svelte/lib/LinkBreakIcon';
  import GearIcon from 'phosphor-svelte/lib/GearIcon';
  import { knownLogin } from '#lib/zobel/bots/bots.svelte.js';
  import { bridgeBotsOf } from '#lib/zobel/bridge-bots.svelte.js';
  import { bridgeWarning } from '#lib/zobel/people/bridge-status.js';
  import { personSheet } from '#lib/zobel/people/sheet.svelte.js';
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
  let bots = $state.raw<Record<string, string[]>>({});
  let ids = $derived(
    chats
      .filter((room) => networkName(room) !== 'Matrix')
      .map((room) => room.room_id)
      .join('\n')
  );
  $effect(() => {
    const account = core.session?.account_id;
    bots = {};
    if (!ids || !account) return;
    let live = true;
    void Promise.all(
      ids.split('\n').map(async (room_id) => {
        const events = await Promise.all(
          ['m.bridge', 'uk.half-shot.bridge'].map((event_type) =>
            core.rpc.room_state
              .eventsRaw({ room_id, event_type, state_key: null })
              .catch(() => [] as unknown[])
          )
        );
        return [room_id, bridgeBotsOf(events.flat())] as const;
      })
    ).then((entries) => {
      if (live) bots = Object.fromEntries(entries);
    });
    return () => {
      live = false;
    };
  });

  function warning(id: string): boolean {
    const names = bots[id];
    return (
      !!names &&
      bridgeWarning(person.messages(id), names, (bot) => {
        const login = knownLogin(bot);
        return login?.accountId === core.session?.account_id ? login : undefined;
      })
    );
  }

  /** Two chats on one network are told apart by their names. */
  let twice = $derived(
    chats.map(networkName).filter((network, index, all) => all.indexOf(network) !== index)
  );
</script>

{#if chats.length > 1}
  {#if warning(roomId)}
    <div class="bridge-warning" role="status">
      <LinkBreakIcon aria-hidden="true" />
      <span>{i18n.t('zobel.people.warning')}</span>
      <a href={resolve('/(app)/bots')}>{i18n.t('zobel.people.check')}</a>
    </div>
  {/if}
  <div class="zobel-networks" role="group" aria-label={i18n.t('zobel.people.writeVia')}>
    {#each chats as room (room.room_id)}
      {const network = $derived(networkName(room))}
      {const current = $derived(room.room_id === roomId)}
      <button
        type="button"
        class={{ current }}
        aria-pressed={current}
        onclick={() => {
          if (!current) void switchNetwork(core, rooms, room.room_id);
        }}
      >
        {#if warning(room.room_id)}
          <LinkBreakIcon aria-label={i18n.t('zobel.people.warning')} />
        {/if}
        {#if room.bridge?.avatar_url}
          <Avatar src={room.bridge.avatar_url} name={network} size="tiny" />
        {/if}
        <span>{twice.includes(network) ? `${network} · ${room.display_name}` : network}</span>
      </button>
    {/each}
    <button
      type="button"
      aria-label={i18n.t('zobel.people.manage')}
      onclick={() => (personSheet.roomId = roomId)}
    >
      <GearIcon aria-hidden="true" />
    </button>
  </div>
{/if}

<style>
  .bridge-warning {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    font-size: var(--font-size-small);
    gap: var(--space-150);
    padding-inline: var(--page-gutter);
  }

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

  button span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bridge-warning span {
    flex: 1;
    overflow: visible;
    white-space: normal;
  }
</style>
