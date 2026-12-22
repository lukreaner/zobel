<!--
  A message of another chat of the person whose chat is open, with that chat's own actions: a
  reaction goes to its network, and a reply opens it to be written there.
-->
<script lang="ts">
  import type { TimelineItemView } from '#src/generated/protocol';
  import { useCoreClient } from '#lib/core/context.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { mediaViewerState } from '#lib/ui/media/media-viewer-state.svelte.js';
  import type { Foreign } from '#lib/zobel/people/merge.js';

  import MessageDialogHost from '../../room/messages/MessageDialogHost.svelte';
  import {
    MessageDialogs,
    provideMessageDialogs,
  } from '../../room/messages/message-dialogs.svelte.js';
  import {
    provideMessageSelection,
    type MessageSelection,
  } from '../../room/messages/message-selection.svelte.js';
  import { TimelineEventIndex } from '../../room/timeline/timeline-event-index';
  import type { TimelineCallbacks } from '../../room/timeline/timeline-row.svelte.js';
  import { provideTimelineRoom } from '../../room/timeline/timeline-room';
  import TimelineItem from '../../room/timeline/TimelineItem.svelte';
  import NetworkMark from './NetworkMark.svelte';
  import { usePersonChat } from './person-chat.svelte.js';
  import { switchNetwork } from './switch-network.svelte.js';

  interface Props {
    foreign: Foreign;
    collapsed: boolean;
    onSenderProfile?: TimelineCallbacks['onSenderProfile'];
    onMatrixLink?: TimelineCallbacks['onMatrixLink'];
    onMenuOpenChange?: (open: boolean) => void;
  }

  let { foreign, collapsed, onSenderProfile, onMatrixLink, onMenuOpenChange }: Props = $props();

  const core = useCoreClient();
  const rooms = useRoomList();
  const person = usePersonChat();

  let roomId = $derived(foreign.roomId);
  let item = $derived(foreign.item);
  let room = $derived(rooms.byId(roomId));
  let chat = $derived(person.other(roomId));
  let events = $derived(
    new TimelineEventIndex(chat?.timeline.items ?? [], chat?.timeline.aggregations ?? [])
  );

  const dialogs = provideMessageDialogs(new MessageDialogs());
  // Selecting several messages is for the open chat's own: a row without a selection offers none.
  provideMessageSelection(null as unknown as MessageSelection);

  function reply(eventId: string): void {
    void switchNetwork(core, rooms, roomId, eventId);
  }

  let callbacks = $derived<TimelineCallbacks>({
    onToggleReaction: chat?.conversation.toggleReaction,
    onVotePoll: chat?.conversation.votePoll,
    onEndPoll: chat?.conversation.endPoll,
    onDelete: chat?.conversation.redact,
    onReply: reply,
    onOpenMedia: (eventId) =>
      mediaViewerState.open(eventId, () => chat?.timeline.items ?? [], reply),
    onSenderProfile,
    onMatrixLink,
  });

  provideTimelineRoom({
    roomId: () => roomId,
    currentUserId: () => core.session?.user_id ?? null,
    canRedactOwn: () => true,
    canRedactOthers: () => false,
    canPin: () => false,
    encrypted: () => room?.encrypted ?? null,
    members: () => [],
    events: () => events,
    callbacks: () => callbacks,
    onMenuOpenChange: () => onMenuOpenChange,
  });
</script>

{#if !collapsed && room}<NetworkMark {room} own={item.is_own} />{/if}
<TimelineItem {item} {collapsed} />
{#if dialogs.stack.length > 0}
  <MessageDialogHost
    {dialogs}
    {events}
    {roomId}
    members={[]}
    currentUserId={core.session?.user_id ?? null}
    readers={(entry: TimelineItemView) => entry.read_by}
    canRedactOwn
    canRedactOthers={false}
    {onMatrixLink}
    {onSenderProfile}
    onToggleReaction={callbacks.onToggleReaction}
    onReply={callbacks.onReply}
    onDelete={callbacks.onDelete}
  />
{/if}
