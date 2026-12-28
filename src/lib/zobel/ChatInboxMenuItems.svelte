<!-- In a chat's menu: put it off (reminders.svelte.ts), archive it, and give it low priority
     (chat-inbox.svelte.ts). -->
<script lang="ts">
  import BrowsersIcon from 'phosphor-svelte/lib/BrowsersIcon';
  import ArchiveIcon from 'phosphor-svelte/lib/ArchiveIcon';
  import ArrowLineDownIcon from 'phosphor-svelte/lib/ArrowLineDownIcon';
  import ClockIcon from 'phosphor-svelte/lib/ClockIcon';
  import UsersThreeIcon from 'phosphor-svelte/lib/UsersThreeIcon';

  import type { RoomListItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import ActionMenuItem from '#lib/ui/primitives/ActionMenuItem.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';

  import { isArchived, isLowPriority, setArchived, setLowPriority } from './chat-inbox.svelte.js';
  import { chatTabs, isWithOne, personOf, toggleTab } from './people/people.svelte.js';
  import { personSheet } from './people/sheet.svelte.js';
  import { chatReminderId, dropReminder, isSnoozed } from './reminders/reminders.svelte.js';
  import { askReminder } from './reminders/sheet.svelte.js';

  let { room }: { room: RoomListItemView } = $props();

  let archivedNow = $derived(isArchived(room));
  let low = $derived(isLowPriority(room.room_id));
  let snoozed = $derived(isSnoozed(room));
</script>

<ActionMenuItem
  onSelect={() => {
    const id = chatReminderId(room.room_id);
    if (snoozed) dropReminder(id);
    else {
      const name = room.display_name;
      askReminder({ id, roomId: room.room_id, eventId: null, text: '', name, sent: null });
    }
  }}
>
  <ClockIcon weight={snoozed ? 'fill' : 'regular'} />
  {i18n.t(snoozed ? 'zobel.reminders.unsnooze' : 'zobel.reminders.snooze')}
</ActionMenuItem>

<ActionMenuItem
  onSelect={() => {
    setArchived(room, !archivedNow);
    if (!archivedNow) {
      toasts.undoable(i18n.t('zobel.inbox.archived'), {
        label: i18n.t('zobel.inbox.undo'),
        onUndo: () => {
          setArchived(room, false);
        },
      });
    }
  }}
>
  <ArchiveIcon weight={archivedNow ? 'fill' : 'regular'} />
  {i18n.t(archivedNow ? 'zobel.inbox.unarchive' : 'zobel.inbox.archiveChat')}
</ActionMenuItem>
<ActionMenuItem
  onSelect={() => {
    setLowPriority(room.room_id, !low);
  }}
>
  <ArrowLineDownIcon weight={low ? 'bold' : 'regular'} />
  {i18n.t(low ? 'zobel.inbox.normalPriority' : 'zobel.inbox.lowPriorityChat')}
</ActionMenuItem>
{#if room.state === 'joined' && room.room_kind !== 'space'}
  <ActionMenuItem onSelect={() => toggleTab(room.room_id)}>
    <BrowsersIcon />
    {i18n.t(chatTabs().includes(room.room_id) ? 'zobel.people.removeTab' : 'zobel.people.openTab')}
  </ActionMenuItem>
{/if}
{#if isWithOne(room) || personOf(room.room_id)}
  <ActionMenuItem
    onSelect={() => {
      personSheet.roomId = room.room_id;
    }}
  >
    <UsersThreeIcon />
    {i18n.t(personOf(room.room_id) ? 'zobel.people.manage' : 'zobel.people.menu')}
  </ActionMenuItem>
{/if}
