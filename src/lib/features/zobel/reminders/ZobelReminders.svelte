<!-- Raises reminders while the app runs, hands them to Android, and holds the two sheets. -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { on } from 'svelte/events';

  import { useCoreClient } from '#lib/core/context.js';
  import { appName } from '#lib/deployment/brand.js';
  import { i18n } from '#lib/i18n.js';
  import { electronBridge } from '#lib/platform/electron.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { planNatively, remindsNatively } from '#lib/zobel/reminders/native-reminders.js';
  import {
    allReminders,
    reminderRevision,
    runReminders,
    wakeReminders,
    type Reminder,
  } from '#lib/zobel/reminders/reminders.svelte.js';

  import { hidesNotificationDetails } from '../../notifications/present';
  import { playNotificationSound } from '../../notifications/sound';
  import DateSheet from './DateSheet.svelte';
  import ReminderSheet from './ReminderSheet.svelte';

  let { onOpen }: { onOpen: (roomId: string, eventId: string | null) => void } = $props();

  const core = useCoreClient();
  const rooms = useRoomList();

  function titleOf(entry: Reminder): string {
    if (!preferences.notificationContent || hidesNotificationDetails()) return appName();
    return i18n.t('zobel.reminders.notification', { name: rooms.labelFor(entry.roomId) });
  }

  function bodyOf(entry: Reminder): string {
    if (!preferences.notificationContent || hidesNotificationDetails()) {
      return i18n.t('zobel.reminders.title');
    }
    return entry.eventId === null
      ? i18n.t('zobel.reminders.chatBack')
      : `${entry.name}: ${entry.text}`;
  }

  function raise(entry: Reminder): void {
    if (remindsNatively()) return;
    if (preferences.notificationSounds) {
      void playNotificationSound('notification').catch(() => undefined);
    }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      const shown = new Notification(titleOf(entry), {
        body: bodyOf(entry),
        tag: `zobel-reminder:${entry.id}`,
        silent: true,
      });
      shown.onclick = () => {
        const electron = electronBridge();
        if (electron) electron.showWindow();
        else globalThis.focus();
        onOpen(entry.roomId, entry.eventId);
        shown.close();
      };
    } catch (error) {
      // A browser on a phone only shows notifications from its worker: the list has it anyway.
      console.debug('[zobel] a reminder could not be shown', error);
    }
  }

  /** The newest message of each chat put off, which decides whether it is done with. */
  let latest = $derived(
    allReminders()
      .filter((entry) => entry.eventId === null)
      .map((entry) => rooms.byId(entry.roomId)?.latest_event?.timestamp ?? 0)
      .join(' ')
  );

  $effect(() => {
    void reminderRevision();
    void latest;
    if (core.status !== 'ready' || !rooms.ready) return;
    void preferences.notificationContent;
    return untrack(() =>
      runReminders({
        raise,
        plan: remindsNatively()
          ? (entries, userId) =>
              void planNatively(entries, userId, {
                channel: i18n.t('zobel.reminders.channel'),
                title: titleOf,
                body: bodyOf,
              })
          : undefined,
        latest: (roomId) => {
          const event = rooms.byId(roomId)?.latest_event;
          return event ? { own: event.own, timestamp: event.timestamp } : null;
        },
      })
    );
  });

  onMount(() =>
    on(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') wakeReminders();
    })
  );
</script>

<ReminderSheet />
<DateSheet />

<style>
  /* The times in messages that can be tapped (date-marks.ts). */
  :global(::highlight(zobel-date)) {
    text-decoration: underline dotted;
    text-underline-offset: 0.2em;
  }
</style>
