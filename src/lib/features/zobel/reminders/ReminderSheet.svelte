<!-- "Remind me": when a message, or a chat put off, is to come back (reminders.svelte.ts). -->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { findDates } from '#lib/zobel/dates/find-dates.js';
  import {
    dropReminder,
    reminderFor,
    restoreReminder,
    setReminder,
  } from '#lib/zobel/reminders/reminders.svelte.js';
  import { reminderSheet, type ReminderTarget } from '#lib/zobel/reminders/sheet.svelte.js';

  import { scheduledTimeLabel } from '../../composer/schedule-time.js';
  import TimeChoices from '../schedule/TimeChoices.svelte';

  let now = $state(Date.now());
  let moment = $state('');
  /** Kept while the sheet closes, so it does not change on its way out. */
  let shown = $state.raw<ReminderTarget | null>(null);
  let open = $derived(reminderSheet.target !== null);
  let chat = $derived(shown?.eventId === null);
  let existing = $derived(reminderFor(shown?.id));
  /** The first time the message names that is still ahead, if it is one to the minute. */
  let named = $derived(
    shown?.sent == null
      ? undefined
      : findDates(shown.text, shown.sent).find((date) => !date.allDay && date.at > now)
  );

  $effect(() => {
    const target = reminderSheet.target;
    if (!target) return;
    shown = target;
    now = Date.now();
    moment = '';
  });

  function close(): void {
    reminderSheet.target = null;
  }

  function choose(at: number): void {
    if (!shown) return;
    const target = shown;
    const before = setReminder({ ...target, at });
    close();
    toasts.undoable(
      i18n.t(chat ? 'zobel.reminders.snoozedUntil' : 'zobel.reminders.setFor', {
        time: scheduledTimeLabel(at, Date.now()),
      }),
      {
        label: i18n.t('zobel.inbox.undo'),
        onUndo: () => {
          if (before) restoreReminder(before);
          else dropReminder(target.id);
        },
      }
    );
  }
</script>

<ResponsiveDialog
  bind:open={
    () => open,
    (next) => {
      if (!next) close();
    }
  }
  label={i18n.t(chat ? 'zobel.reminders.snoozeTitle' : 'zobel.reminders.title')}
  closeLabel={i18n.t('common.close')}
>
  {#if shown}
    <div class="zobel-reminder-sheet">
      <h2>{i18n.t(chat ? 'zobel.reminders.snoozeTitle' : 'zobel.reminders.title')}</h2>
      {#if chat}
        <p class="hint">{i18n.t('zobel.reminders.snoozeHint', { name: shown.name })}</p>
      {:else if shown.text !== ''}
        <blockquote dir="auto"><strong>{shown.name}</strong> {shown.text}</blockquote>
      {/if}
      <TimeChoices
        {now}
        bind:moment
        first={named ? { label: i18n.t('zobel.reminders.named'), at: named.at } : null}
        confirm={i18n.t('zobel.reminders.confirm')}
        onChoose={choose}
      />
      {#if existing}
        <div class="existing">
          <span>
            {i18n.t('zobel.reminders.setFor', { time: scheduledTimeLabel(existing.at, now) })}
          </span>
          <Button
            size="small"
            variant="ghost"
            onclick={() => {
              dropReminder(existing.id);
              close();
            }}
          >
            {i18n.t('zobel.reminders.remove')}
          </Button>
        </div>
      {/if}
    </div>
  {/if}
</ResponsiveDialog>

<style>
  .zobel-reminder-sheet {
    display: grid;
    gap: var(--space-300);
    padding-block-end: var(--space-200);
    width: min(26rem, 100%);
  }

  h2 {
    font-size: var(--font-size-label);
    font-weight: var(--font-weight-500);
    margin: 0;
    padding-inline: var(--space-300);
  }

  .hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
    padding-inline: var(--space-300);
  }

  blockquote {
    border-inline-start: 3px solid var(--primary-main);
    -webkit-box-orient: vertical;
    display: -webkit-box;
    font-size: var(--font-size-small);
    -webkit-line-clamp: 2;
    margin: 0 var(--space-300);
    overflow: hidden;
    overflow-wrap: anywhere;
    padding-inline-start: var(--space-200);
  }

  .existing {
    align-items: center;
    border-top: var(--border-width) solid var(--surface-container-line);
    color: var(--surface-var-on-container);
    display: flex;
    font-size: var(--font-size-small);
    gap: var(--space-200);
    justify-content: space-between;
    padding: var(--space-200) var(--space-300) 0;
  }
</style>
