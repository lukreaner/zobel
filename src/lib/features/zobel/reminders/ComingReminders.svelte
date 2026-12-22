<!-- Under the list of chats: its messages that come back later, to look at, move or drop. -->
<script lang="ts">
  import ClockIcon from 'phosphor-svelte/lib/ClockIcon';

  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { comingReminders } from '#lib/zobel/reminders/reminders.svelte.js';
  import { askReminder } from '#lib/zobel/reminders/sheet.svelte.js';

  import { scheduledTimeLabel } from '../../composer/schedule-time.js';

  let { roomIds }: { roomIds: ReadonlySet<string> } = $props();

  const rooms = useRoomList();
  let coming = $derived(comingReminders((roomId) => roomIds.has(roomId)));
</script>

{#each coming as entry (entry.id)}
  <button
    type="button"
    class="zobel-coming"
    aria-label={i18n.t('zobel.reminders.change', {
      name: rooms.labelFor(entry.roomId),
      time: scheduledTimeLabel(entry.at, Date.now()),
    })}
    onclick={() => {
      askReminder({ ...entry, sent: null });
    }}
  >
    <ClockIcon aria-hidden="true" />
    <span class="text">
      <span class="name">{rooms.labelFor(entry.roomId)}</span>
      <span class="said" dir="auto">{entry.name}: {entry.text}</span>
    </span>
    <time>{scheduledTimeLabel(entry.at, Date.now())}</time>
  </button>
{/each}

<style>
  .zobel-coming {
    align-items: center;
    background: none;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    cursor: pointer;
    display: flex;
    font: inherit;
    gap: var(--space-300);
    min-height: var(--target-hit);
    padding: var(--space-200) var(--space-400);
    text-align: start;
    width: 100%;
  }

  .zobel-coming:hover {
    background: var(--bg-container-hover);
  }

  .zobel-coming > :global(svg) {
    color: var(--surface-var-on-container);
    flex: none;
    height: var(--icon-size-medium);
    width: var(--icon-size-medium);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .name,
  .said {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .said,
  time {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }
</style>
