<!--
  The "Seen" button below a timeline whose read receipts are sent by hand. It shows once
  the reader has had unread messages on screen, and sends the receipt the timeline kept back.
  An unread chat keeps the button's place free from the start, so the messages do not jump up
  when it appears a moment after them.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import ChecksIcon from 'phosphor-svelte/lib/ChecksIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';

  import type { TimelineItemView } from '#src/generated/protocol';

  import type { HeldReadReceipt } from './manual-read-receipts.svelte.js';

  interface Props {
    /** Whether this chat's read receipts wait for the reader. */
    manual: boolean;
    receipt: HeldReadReceipt;
    roomId?: string;
    threadRootId?: string | null;
    /** Whether the chat counts as unread. A thread is asked about separately. */
    unread: boolean;
    /** The messages on screen; a thread is judged by its newest one. */
    items?: readonly TimelineItemView[];
    onSeen: (eventId: string) => Promise<void>;
    /** Whether the button is there, for the timeline (bindable). */
    shown?: boolean;
    /** Shown under the button while it is there: the typing indicator (`typingBelowSeen`). */
    below?: Snippet;
  }

  let {
    manual,
    receipt,
    roomId,
    threadRootId = null,
    unread,
    items = [],
    onSeen,
    shown = $bindable(false),
    below,
  }: Props = $props();
  const core = useCoreClient();

  let threadUnread = $state(false);

  interface Newest {
    timestamp: number;
    own: boolean;
  }

  function newestOf(list: readonly TimelineItemView[]): Newest | null {
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const item = list[index];
      if (item.event_id) return { timestamp: item.timestamp, own: item.is_own };
    }
    return null;
  }

  let newestTimestamp = $derived(newestOf(items)?.timestamp ?? null);
  let newestOwn = $derived(newestOf(items)?.own ?? false);

  async function threadHasUnread(
    room: string,
    root: string,
    newest: Newest | null
  ): Promise<boolean> {
    try {
      const read = await core.rpc.timeline.unreadDiagnostics({
        room_id: room,
        thread_roots: [root],
      });
      const thread = read.threads.find((entry) => entry.root_event_id === root);
      if (thread?.receipt_event_id) return thread.unread > 0;
      if (thread !== undefined && thread.unread > 0) return true;
      // Never read in this thread: Sable's core counts nothing then, and Sable goes by the
      // read receipt in the main chat, which covers everything sent before it.
      if (newest === null) return true;
      if (newest.own) return false;
      return newest.timestamp > (read.unthreaded_receipt_timestamp ?? 0);
    } catch (error) {
      // Better a button too many than a thread that can never be marked as read.
      console.debug('[zobel] the read state of the thread is unknown', error);
      return true;
    }
  }

  $effect(() => {
    const root = threadRootId;
    if (!manual || !roomId || root === null || receipt.eventId === null) return;
    const newest = newestTimestamp === null ? null : { timestamp: newestTimestamp, own: newestOwn };

    let current = true;
    void threadHasUnread(roomId, root, newest).then((value) => {
      if (current) threadUnread = value;
    });
    return () => {
      current = false;
    };
  });

  let waiting = $derived(
    manual && receipt.eventId !== null && (threadRootId === null ? unread : threadUnread)
  );
  $effect(() => {
    shown = waiting;
  });
  /** The button is about to come: nothing has been on screen yet, but the chat is unread. */
  let expected = $derived(manual && threadRootId === null && unread && receipt.eventId === null);

  // Switched off while a receipt was waiting: it goes out now, as it would have without this.
  $effect(() => {
    if (manual || receipt.eventId === null) return;
    untrack(() => receipt.send(onSeen)).catch((error: unknown) => {
      console.warn('[zobel] sending the held read receipt failed', error);
    });
  });

  function confirm(): void {
    receipt.send(onSeen).catch((error: unknown) => {
      console.warn('[zobel] sending the read receipt failed', error);
      toasts.error(i18n.t('zobel.seenFailed'));
    });
  }
</script>

{#if waiting}
  <div class={['seen-bar', { 'with-below': below }]}>
    <Button class="seen-button" loading={receipt.sending} onclick={confirm}>
      <ChecksIcon aria-hidden="true" />
      {i18n.t('zobel.seen')}
    </Button>
    {#if below}
      <div class="below">{@render below()}</div>
    {/if}
  </div>
{:else if expected}
  <div class="seen-bar expected" aria-hidden="true" inert>
    <Button class="seen-button" tabindex={-1}>
      <ChecksIcon aria-hidden="true" />
      {i18n.t('zobel.seen')}
    </Button>
  </div>
{/if}

<style>
  /*
   * In a chat with a background, Sable lays the composer over the bottom of the chat
   * (`--composer-overlap`) and the timeline keeps that much room below its last message. The
   * bar, below the timeline, would sit behind the composer: it moves up into the gap above it.
   */
  .seen-bar {
    display: flex;
    flex: none;
    justify-content: center;
    padding: var(--space-100) var(--page-gutter);
    position: relative;
    translate: 0 calc(-1 * var(--composer-overlap, 0px));
    z-index: 1;
  }

  .seen-bar :global(.seen-button) {
    border-radius: var(--radii-pill);
  }

  /* The typing indicator under the button, with its room kept so the chat does not jump. */
  .seen-bar.with-below {
    align-items: center;
    flex-direction: column;
    gap: var(--space-100);
  }

  .seen-bar .below {
    align-self: stretch;
    display: flex;
    min-height: 1.125rem;
  }

  .seen-bar.expected {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: no-preference) {
    .seen-bar:not(.expected) :global(.seen-button) {
      animation: seen-in 160ms ease-out;
    }
  }

  @keyframes seen-in {
    from {
      opacity: 0;
    }
  }

  /* In this layout the composer below reaches up into the timeline by this much. */
  @media (--app-layout) {
    .seen-bar {
      padding-block-end: calc(var(--space-100) + var(--space-300));
    }
  }
</style>
