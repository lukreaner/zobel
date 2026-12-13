<script lang="ts">
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
  import ChecksIcon from 'phosphor-svelte/lib/ChecksIcon';
  import ClockIcon from 'phosphor-svelte/lib/ClockIcon';
  import type { RoomListItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';

  /**
   * Zobel: in front of a chat's message preview, whether your own last message is still being
   * sent (a clock), has been sent (a tick) or has been read by someone else (a double tick), with
   * the setting `chatListStatus`. The core sends `zobel_read` only when it is true, and it is not
   * among the generated types (`crates/sable-core/src/view/zobel_read.rs`).
   */
  interface Props {
    room?: RoomListItemView;
  }

  let { room }: Props = $props();

  let status = $derived.by<keyof typeof labels | null>(() => {
    const event = room?.latest_event;
    if (!preferences.chatListStatus || !event?.own) return null;
    if (event.sending) return 'sending';
    return (event as typeof event & { zobel_read?: boolean }).zobel_read ? 'read' : 'sent';
  });

  const labels = {
    sending: 'zobel.messageSending',
    sent: 'zobel.messageSent',
    read: 'zobel.messageRead',
  } as const;
</script>

{#if status}
  <span
    class="zobel-message-status"
    data-status={status}
    role="img"
    aria-label={i18n.t(labels[status])}
  >
    {#if status === 'sending'}<ClockIcon size="1em" />{:else if status === 'read'}<ChecksIcon
        size="1em"
        weight="bold"
      />{:else}<CheckIcon size="1em" weight="bold" />{/if}
  </span>
{/if}

<style>
  .zobel-message-status {
    display: inline-flex;
    margin-inline-end: var(--space-100);
    vertical-align: -0.125em;
  }

  /* Colours from `sable-fixes.css`, which a design of the design editor may change. */
  .zobel-message-status[data-status='sent'] {
    color: var(--zobel-tick-sent);
  }

  .zobel-message-status[data-status='read'] {
    color: var(--zobel-tick-read);
  }

  .zobel-message-status[data-status='sending'] {
    color: var(--zobel-tick-sending);
    opacity: var(--opacity-p300, 0.6);
  }
</style>
