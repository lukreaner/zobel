<!--
  Above the list of chats: the reminders that are due, until opened or ticked off. A tap goes to
  the message, or to the chat that was put off.
-->
<script lang="ts">
  import BellRingingIcon from 'phosphor-svelte/lib/BellRingingIcon';
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
  import ClockIcon from 'phosphor-svelte/lib/ClockIcon';

  import { i18n } from '#lib/i18n.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import { useCoreClient } from '#lib/core/context.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { dismissNatively } from '#lib/zobel/reminders/native-reminders.js';
  import {
    dropReminder,
    dueReminders,
    restoreReminder,
    type Reminder,
  } from '#lib/zobel/reminders/reminders.svelte.js';
  import { askReminder } from '#lib/zobel/reminders/sheet.svelte.js';

  import { scheduledTimeLabel } from '../../composer/schedule-time.js';

  let { onNavigate }: { onNavigate?: (href: string) => void } = $props();

  const core = useCoreClient();
  const rooms = useRoomList();
  let due = $derived(dueReminders());

  function done(entry: Reminder, undo: boolean): void {
    const dropped = dropReminder(entry.id);
    const user = core.session?.user_id;
    if (user) void dismissNatively(entry, user);
    if (!undo || !dropped) return;
    toasts.undoable(i18n.t('zobel.reminders.done'), {
      label: i18n.t('zobel.inbox.undo'),
      onUndo: () => {
        restoreReminder(dropped);
      },
    });
  }
</script>

{#if due.length > 0}
  <section class="zobel-due" aria-label={i18n.t('zobel.reminders.due')}>
    {#each due as entry (entry.id)}
      {@const href = roomSectionPath(rooms.rooms, entry.roomId, entry.eventId)}
      <div class="entry">
        <!-- eslint-disable svelte/no-navigation-without-resolve -- roomSectionPath() resolves the route itself -->
        <a
          class="open"
          {href}
          draggable="false"
          onclick={() => {
            onNavigate?.(href);
            done(entry, false);
          }}
        >
          <BellRingingIcon weight="fill" aria-hidden="true" />
          <span class="text">
            <span class="where">
              <strong>{rooms.labelFor(entry.roomId)}</strong>
              <time>{scheduledTimeLabel(entry.at, Date.now())}</time>
            </span>
            <span class="said" dir="auto">
              {entry.eventId === null
                ? i18n.t('zobel.reminders.chatBack')
                : `${entry.name}: ${entry.text}`}
            </span>
          </span>
        </a>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
        <IconButton
          variant="ghost"
          size="small"
          label={i18n.t('zobel.reminders.later')}
          onclick={() => {
            askReminder({ ...entry, sent: null });
          }}
        >
          <ClockIcon />
        </IconButton>
        <IconButton
          variant="ghost"
          size="small"
          label={i18n.t('zobel.reminders.tickOff')}
          onclick={() => {
            done(entry, true);
          }}
        >
          <CheckIcon />
        </IconButton>
      </div>
    {/each}
  </section>
{/if}

<style>
  .zobel-due {
    display: grid;
    gap: var(--space-100);
    margin: var(--space-200);
  }

  .entry {
    align-items: center;
    background: color-mix(in srgb, var(--primary-container) 60%, transparent);
    border-radius: var(--radius);
    color: var(--bg-on-container);
    display: flex;
    gap: var(--space-050);
    padding-inline-end: var(--space-100);
  }

  .open {
    align-items: center;
    border-radius: var(--radius);
    color: inherit;
    display: flex;
    flex: 1;
    gap: var(--space-200);
    min-width: 0;
    padding: var(--space-200);
    text-decoration: none;
  }

  .open:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .open > :global(svg) {
    color: var(--primary-main);
    flex: none;
    height: var(--icon-size-medium);
    width: var(--icon-size-medium);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .where {
    align-items: baseline;
    display: flex;
    gap: var(--space-200);
    justify-content: space-between;
  }

  .where strong,
  .said {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  time,
  .said {
    font-size: var(--font-size-small);
  }

  time {
    flex: none;
    opacity: var(--opacity-p300);
  }
</style>
