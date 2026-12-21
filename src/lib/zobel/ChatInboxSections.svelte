<!--
  Under the list of chats: "Low priority", open, and what comes back later (chats put off and
  reminders of messages, reminders.svelte.ts) and the "Archive", closed until opened
  (chat-inbox.svelte.ts). Their rows are drawn by the list's own snippet, so they look and act
  like the others.
-->
<script lang="ts" generics="Row extends { key: string; roomId: string }">
  import type { Snippet } from 'svelte';

  import type { RoomListItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';

  import { forgetReturned } from './chat-inbox.svelte.js';

  interface Props {
    low: Row[];
    snoozed: Row[];
    /** How many reminders of messages in these chats are to come, and how they are drawn. */
    comingCount: number;
    coming: Snippet;
    archive: Row[];
    /** The list's own row, as it draws its chats. */
    row: Snippet<[Row, boolean]>;
    /** The list's own heading of a section: label, closed, the list it controls, toggle. */
    heading: Snippet<[string, boolean, string, () => void]>;
    collapsed: boolean;
    /** Every chat of the list, so those back from the archive are forgotten there. */
    rooms: readonly RoomListItemView[];
    listId: string;
  }

  let {
    low,
    snoozed,
    comingCount,
    coming,
    archive,
    row,
    heading,
    collapsed,
    rooms,
    listId,
  }: Props = $props();

  function toggleLow(): void {
    lowClosed = !lowClosed;
  }

  function toggleArchive(): void {
    archiveClosed = !archiveClosed;
  }

  function toggleLater(): void {
    laterClosed = !laterClosed;
  }

  let lowClosed = $state(false);
  let laterClosed = $state(true);
  let archiveClosed = $state(true);

  $effect(() => {
    forgetReturned(rooms);
  });
</script>

{#if low.length > 0}
  {#if !collapsed}
    {@render heading(
      i18n.t('zobel.inbox.lowPriority', { count: low.length }),
      lowClosed,
      `${listId}-low`,
      toggleLow
    )}
  {/if}
  <div id={`${listId}-low`} class={['room-list zobel-low-priority', { collapsed }]}>
    {#if !lowClosed || collapsed}
      {#each low as item (item.key)}
        {@render row(item, false)}
      {/each}
    {/if}
  </div>
{/if}

{#if !collapsed && snoozed.length + comingCount > 0}
  {@render heading(
    i18n.t('zobel.reminders.laterSection', { count: snoozed.length + comingCount }),
    laterClosed,
    `${listId}-later`,
    toggleLater
  )}
  <div id={`${listId}-later`} class="room-list zobel-later">
    {#if !laterClosed}
      {@render coming()}
      {#each snoozed as item (item.key)}
        {@render row(item, false)}
      {/each}
    {/if}
  </div>
{/if}

{#if archive.length > 0}
  {#if !collapsed}
    {@render heading(
      i18n.t('zobel.inbox.archive', { count: archive.length }),
      archiveClosed,
      `${listId}-archive`,
      toggleArchive
    )}
  {/if}
  <div id={`${listId}-archive`} class={['room-list zobel-archive', { collapsed }]}>
    {#if !archiveClosed}
      {#each archive as item (item.key)}
        {@render row(item, false)}
      {/each}
    {/if}
  </div>
{/if}
