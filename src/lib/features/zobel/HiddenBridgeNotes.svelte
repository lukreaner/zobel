<!--
  Under the timeline of a bridged chat with "Hide what bridges write themselves" on: a small note
  while the bridge's bot has written something the chat leaves out, such as a message that
  could not be delivered. It opens to show those messages; "OK" puts it away until the bot
  writes again (`src/lib/zobel/bridge-notes.svelte.ts`).
-->
<script lang="ts">
  import CaretUpIcon from 'phosphor-svelte/lib/CaretUpIcon';
  import RobotIcon from 'phosphor-svelte/lib/RobotIcon';

  import type { TimelineItemView } from '#src/generated/protocol';
  import FormattedBody from '#lib/features/room/messages/FormattedBody.svelte';
  import { i18n } from '#lib/i18n.js';
  import { senderDisplayName } from '#lib/personas/persona.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { formatMessageTimestamp } from '#lib/ui/date-time.js';
  import {
    hiddenBridgeMessages,
    markBridgeNotesSeen,
    newBridgeNotes,
  } from '#lib/zobel/bridge-notes.svelte.js';

  interface Props {
    roomId: string;
    items: readonly TimelineItemView[];
  }

  let { roomId, items }: Props = $props();

  let open = $state(false);
  let hidden = $derived(hiddenBridgeMessages(items));
  let fresh = $derived(newBridgeNotes(roomId, hidden));
  const panelId = $props.id();

  function done(): void {
    const latest = hidden.at(-1)?.timestamp ?? Date.now();
    markBridgeNotesSeen(roomId, latest);
    open = false;
  }

  function text(item: TimelineItemView): string | null {
    const { content } = item;
    if (content.kind === 'message') return null;
    if ('caption' in content && content.caption) return content.caption;
    if ('filename' in content) return content.filename;
    if ('body' in content && typeof content.body === 'string') return content.body;
    return i18n.t('zobel.bridgeNotes.other');
  }
</script>

{#if fresh.length > 0}
  <div class="bridge-notes">
    {#if open}
      <div class="bridge-notes-panel" id={panelId}>
        <ol class="bridge-notes-list">
          {#each fresh as item (item.id)}
            <li class="bridge-note">
              <span class="bridge-note-meta">
                {senderDisplayName(item)}
                ·
                <time datetime={new Date(item.timestamp).toISOString()}
                  >{formatMessageTimestamp(item.timestamp)}</time
                >
              </span>
              {#if item.content.kind === 'message'}
                <FormattedBody html={item.content.html} />
              {:else}
                <p class="bridge-note-text">{text(item)}</p>
              {/if}
            </li>
          {/each}
        </ol>
        <div class="bridge-notes-actions">
          <Button size="small" variant="primary" onclick={done}>
            {i18n.t('zobel.bridgeNotes.done')}
          </Button>
        </div>
      </div>
    {/if}
    <Button
      class="bridge-notes-button"
      size="small"
      variant="secondary"
      aria-expanded={open}
      aria-controls={panelId}
      onclick={() => (open = !open)}
    >
      <RobotIcon aria-hidden="true" />
      {i18n.t('zobel.bridgeNotes.count', { count: fresh.length })}
      <CaretUpIcon class={['bridge-notes-caret', { open }]} aria-hidden="true" />
    </Button>
  </div>
{/if}

<style>
  /* Like the "Seen" button: under the timeline, moved up where the composer reaches over it. */
  .bridge-notes {
    align-items: center;
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--space-200);
    padding: var(--space-100) var(--page-gutter);
    position: relative;
    translate: 0 calc(-1 * var(--composer-overlap, 0px));
    z-index: 1;
  }

  .bridge-notes :global(.bridge-notes-button) {
    border-radius: var(--radii-pill);
  }

  .bridge-notes :global(.bridge-notes-caret) {
    rotate: 180deg;
  }

  .bridge-notes :global(.bridge-notes-caret.open) {
    rotate: 0deg;
  }

  .bridge-notes-panel {
    background: var(--surface-container);
    border-radius: var(--radius);
    box-shadow: var(--shadow-dialog);
    display: flex;
    flex-direction: column;
    gap: var(--space-200);
    max-height: min(50vh, 24rem);
    max-width: min(36rem, 100%);
    overflow-y: auto;
    padding: var(--space-300);
    width: 100%;
  }

  .bridge-notes-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-300);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .bridge-note {
    display: flex;
    flex-direction: column;
    gap: var(--space-050);
    overflow-wrap: anywhere;
  }

  .bridge-note-meta {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .bridge-note-text {
    margin: 0;
  }

  .bridge-notes-actions {
    display: flex;
    justify-content: flex-end;
  }

  @media (--app-layout) {
    .bridge-notes {
      padding-block-end: calc(var(--space-100) + var(--space-300));
    }
  }
</style>
