<!--
  Keeps the widget on Android's home screen as the list of chats is (docs/zobel.md, "The
  widget"). Draws nothing here.
-->
<script lang="ts">
  import { untrack } from 'svelte';

  import type { RoomListItemView } from '#src/generated/protocol';
  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { loadMediaUrl } from '#lib/ui/media-url.js';
  import { soleFace } from '#lib/zobel/chat-faces.js';
  import { isArchived, isLowPriority } from '#lib/zobel/chat-inbox.svelte.js';
  import { putWidgetPicture, updateWidget } from '#lib/zobel/home/native-home.js';
  import { avatarKey, widgetRows } from '#lib/zobel/home/widget-rows.js';
  import { isSnoozed } from '#lib/zobel/reminders/reminders.svelte.js';

  import { hidesNotificationDetails } from '../../notifications/present';
  import { previewText } from '../../sidebar/preview-text';

  const core = useCoreClient();
  const rooms = useRoomList();
  /** Many rows change at once while the app syncs. */
  const WAIT_MS = 1500;
  /** Pictures that could not be had: not asked for again with every new message. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a record, nothing draws from it
  const failed = new Set<string>();

  function pictureOf(room: RoomListItemView): string | null {
    return room.display_avatar_url ?? soleFace(room)?.avatar_url ?? null;
  }

  let update = $derived.by(() => {
    const userId = core.session?.user_id;
    if (!userId || core.status !== 'ready' || !rooms.ready) return null;
    // Whoever locks the app or keeps text out of notifications does not want it on the home screen.
    const previews =
      preferences.widgetPreviews &&
      !preferences.appLock &&
      preferences.notificationContent &&
      !hidesNotificationDetails();
    return {
      userId,
      show: preferences.widgetChats,
      previews,
      chats: widgetRows(rooms.rooms, {
        show: preferences.widgetChats,
        previews,
        unreadFor: rooms.badgeUnreadFor,
        hidden: (room) => isArchived(room) || isLowPriority(room.room_id) || isSnoozed(room),
        said: (room) => {
          const said = room.latest_event && previewText(room.latest_event);
          if (!said) return '';
          const sender = room.latest_event?.own
            ? i18n.t('nav.previewYou')
            : room.latest_event?.sender_label;
          return sender ? `${sender}: ${said}` : said;
        },
        avatarOf: pictureOf,
      }),
    };
  });
  let written = '';

  $effect(() => {
    const next = update;
    if (!next) return;
    const text = JSON.stringify(next);
    if (text === written) return;
    const timer = setTimeout(
      () => {
        written = text;
        untrack(() => void send(next));
      },
      written === '' || document.visibilityState === 'hidden' ? 0 : WAIT_MS
    );
    return () => {
      clearTimeout(timer);
    };
  });

  async function send(next: NonNullable<typeof update>): Promise<void> {
    try {
      const missing = await updateWidget(next);
      for (const room of rooms.rooms) {
        const url = pictureOf(room);
        const key = url === null ? '' : avatarKey(url);
        if (url === null || !missing.includes(key) || failed.has(key)) continue;
        missing.splice(missing.indexOf(key), 1);
        try {
          await putWidgetPicture(key, await loadMediaUrl(core, url, 128, 128));
        } catch (error) {
          failed.add(key);
          console.debug('[zobel] a picture for the widget could not be had', error);
        }
      }
    } catch (error) {
      console.debug('[zobel] the widget was not updated', error);
    }
  }
</script>
