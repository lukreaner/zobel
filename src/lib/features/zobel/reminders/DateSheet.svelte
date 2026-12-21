<!--
  A time tapped in a message: be reminded then or before, or put it in a calendar, the device's
  or one of Sable's (rooms the reader may write in).
-->
<script lang="ts">
  import AlarmIcon from 'phosphor-svelte/lib/AlarmIcon';
  import BellRingingIcon from 'phosphor-svelte/lib/BellRingingIcon';
  import CalendarPlusIcon from 'phosphor-svelte/lib/CalendarPlusIcon';
  import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon';
  import DotsThreeIcon from 'phosphor-svelte/lib/DotsThreeIcon';

  import { buildEvent, type CalendarDraft } from '#lib/calendar/calendar-events.js';
  import { useCoreClient } from '#lib/core/context.js';
  import { currentLocale, i18n } from '#lib/i18n.js';
  import { saveBytes } from '#lib/platform/files.js';
  import { roomPermissionsFor } from '#lib/rooms/room-permissions.svelte.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { formatTime } from '#lib/ui/date-time.js';
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import type { FoundDate } from '#lib/zobel/dates/find-dates.js';
  import { appointmentOf, icsFile, titleFrom } from '#lib/zobel/dates/ics.js';
  import { insertsAppointments, insertAppointment } from '#lib/zobel/home/native-home.js';
  import { dropReminder, setReminder } from '#lib/zobel/reminders/reminders.svelte.js';
  import {
    askReminder,
    dateSheet,
    type ReminderTarget,
  } from '#lib/zobel/reminders/sheet.svelte.js';

  import CalendarEventDialog from '../../calendar/CalendarEventDialog.svelte';
  import { scheduledTimeLabel } from '../../composer/schedule-time.js';

  const MINUTE = 60_000;
  const core = useCoreClient();
  const rooms = useRoomList();
  const permissions = roomPermissionsFor(core);

  let shown = $state.raw<{ target: ReminderTarget; date: FoundDate } | null>(null);
  let now = $state(Date.now());
  let open = $derived(dateSheet.target !== null);
  /** The calendar an appointment is being written into. */
  let calendar = $state<string | null>(null);

  $effect(() => {
    const { target, date } = dateSheet;
    if (!target || !date) return;
    shown = { target, date };
    now = Date.now();
  });

  let calendars = $derived(
    rooms.rooms.filter(
      (room) =>
        room.room_kind === 'calendar' &&
        room.state === 'joined' &&
        permissions.get(room.room_id)?.can_post !== false
    )
  );
  let appointment = $derived(
    shown &&
      appointmentOf(
        shown.date,
        titleFrom(shown.target.text, i18n.t('zobel.dates.untitled')),
        `${shown.target.name}: ${shown.target.text}`
      )
  );
  let heading = $derived.by(() => {
    if (!shown) return '';
    const day = new Date(shown.date.at).toLocaleDateString(currentLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(new Date(shown.date.at).getFullYear() === new Date(now).getFullYear()
        ? {}
        : { year: 'numeric' }),
    });
    if (shown.date.allDay) return day;
    const time = formatTime(shown.date.at);
    return `${day}, ${shown.date.end === null ? time : `${time} – ${formatTime(shown.date.end)}`}`;
  });

  function hourOf(time: number, hour: number, days = 0): number {
    const day = new Date(time);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days, hour).getTime();
  }

  /** When to be reminded: at the time or an hour before; of a day, that morning or the eve. */
  let offers = $derived.by((): { key: string; at: number }[] => {
    if (!shown) return [];
    const { at, allDay } = shown.date;
    const all = allDay
      ? [
          { key: 'zobel.dates.remindMorning', at: hourOf(at, 9) },
          { key: 'zobel.dates.remindEve', at: hourOf(at, 18, -1) },
        ]
      : [
          { key: 'zobel.dates.remindThen', at },
          { key: 'zobel.dates.remindHour', at: at - 60 * MINUTE },
        ];
    return all.filter((offer) => offer.at > now + MINUTE);
  });

  function close(): void {
    dateSheet.target = null;
    dateSheet.date = null;
  }

  function remind(at: number): void {
    if (!shown) return;
    const { target } = shown;
    setReminder({ ...target, at });
    close();
    toasts.undoable(
      i18n.t('zobel.reminders.setFor', { time: scheduledTimeLabel(at, Date.now()) }),
      { label: i18n.t('zobel.inbox.undo'), onUndo: () => dropReminder(target.id) }
    );
  }

  async function toDevice(): Promise<void> {
    if (!appointment) return;
    const entry = appointment;
    close();
    try {
      if (insertsAppointments()) {
        await insertAppointment(entry);
        return;
      }
      const file = new TextEncoder().encode(icsFile(entry, crypto.randomUUID()));
      const name = `${entry.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'zobel'}.ics`;
      await saveBytes(file, name, 'text/calendar');
    } catch (error) {
      console.warn('[zobel] an appointment did not reach the calendar', error);
      toasts.error(i18n.t('errors.actionFailed'));
    }
  }

  async function toCalendar(draft: CalendarDraft): Promise<void> {
    if (calendar === null) return;
    const event = buildEvent(
      draft,
      null,
      crypto.randomUUID(),
      Date.now(),
      Intl.DateTimeFormat().resolvedOptions().timeZone
    );
    await core.rpc.calendar.saveEvent({ room_id: calendar, event, replaces: null });
    toasts.info(i18n.t('zobel.dates.added', { name: rooms.labelFor(calendar) }));
  }
</script>

<ResponsiveDialog
  bind:open={
    () => open,
    (next) => {
      if (!next) close();
    }
  }
  label={heading}
  closeLabel={i18n.t('common.close')}
>
  {#if shown}
    <div class="zobel-date-sheet">
      <h2>{heading}</h2>
      <div class="actions">
        {#each offers as offer, index (offer.key)}
          <button type="button" class="action" onclick={() => remind(offer.at)}>
            {#if index === 0}<BellRingingIcon aria-hidden="true" />{:else}<AlarmIcon
                aria-hidden="true"
              />{/if}
            <span>{i18n.t(offer.key)}</span>
            <span class="at">{scheduledTimeLabel(offer.at, now)}</span>
          </button>
        {/each}
        <button
          type="button"
          class="action"
          onclick={() => {
            const target = shown?.target;
            close();
            if (target) askReminder(target);
          }}
        >
          <DotsThreeIcon aria-hidden="true" />
          <span>{i18n.t('zobel.dates.remindOther')}</span>
        </button>
        <hr />
        <button type="button" class="action" onclick={() => void toDevice()}>
          <CalendarPlusIcon aria-hidden="true" />
          <span>
            {i18n.t(insertsAppointments() ? 'zobel.dates.toDevice' : 'zobel.dates.toFile')}
          </span>
        </button>
        {#each calendars as room (room.room_id)}
          <button
            type="button"
            class="action"
            onclick={() => {
              calendar = room.room_id;
              close();
            }}
          >
            <CalendarDotsIcon aria-hidden="true" />
            <span>{i18n.t('zobel.dates.toCalendar', { name: rooms.labelFor(room.room_id) })}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</ResponsiveDialog>

{#if calendar !== null && appointment}
  <CalendarEventDialog
    open
    item={null}
    prefill={appointment}
    onOpenChange={(next) => {
      if (!next) calendar = null;
    }}
    onSave={toCalendar}
  />
{/if}

<style>
  .zobel-date-sheet {
    display: grid;
    gap: var(--space-200);
    padding-block-end: var(--space-200);
    width: min(26rem, 100%);
  }

  h2 {
    font-size: var(--font-size-label);
    font-weight: var(--font-weight-500);
    margin: 0;
    padding-inline: var(--space-300);
  }

  .actions {
    display: grid;
  }

  .action {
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
    padding: var(--space-200) var(--space-300);
    text-align: start;
    width: 100%;
  }

  .action:hover {
    background: var(--surface-container-hover);
  }

  .action > :global(svg) {
    flex: none;
    height: var(--icon-size-medium);
    width: var(--icon-size-medium);
  }

  .action > span:first-of-type {
    flex: 1;
    min-width: 0;
  }

  .at {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  hr {
    border: 0;
    border-top: var(--border-width) solid var(--surface-container-line);
    margin: var(--space-100) var(--space-300);
    width: auto;
  }
</style>
