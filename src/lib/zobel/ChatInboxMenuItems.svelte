<!-- In a chat's menu: archive it, and give it low priority (chat-inbox.svelte.ts). -->
<script lang="ts">
  import ArchiveIcon from 'phosphor-svelte/lib/ArchiveIcon';
  import ArrowLineDownIcon from 'phosphor-svelte/lib/ArrowLineDownIcon';

  import type { RoomListItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import ActionMenuItem from '#lib/ui/primitives/ActionMenuItem.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';

  import { isArchived, isLowPriority, setArchived, setLowPriority } from './chat-inbox.svelte.js';

  let { room }: { room: RoomListItemView } = $props();

  let archivedNow = $derived(isArchived(room));
  let low = $derived(isLowPriority(room.room_id));
</script>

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
