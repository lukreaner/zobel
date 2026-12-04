<!--
  The conversation with the bot: its recent replies as it wrote them, pictures such as login QR
  codes large, and a field to answer its questions (a phone number, a code) or to send any
  command by hand.
-->
<script lang="ts">
  import PaperPlaneRightIcon from 'phosphor-svelte/lib/PaperPlaneRightIcon';

  import FormattedBody from '#lib/features/room/messages/FormattedBody.svelte';
  import { currentLocale, i18n } from '#lib/i18n.js';
  import MediaImage from '#lib/ui/MediaImage.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import type { BotConversation } from '#lib/zobel/bots/conversation.svelte.js';

  interface Props {
    conversation: BotConversation;
  }

  let { conversation }: Props = $props();

  /** How many of the latest messages the page shows. */
  const SHOWN = 25;

  let draft = $state('');
  let sending = $state(false);
  let list = $state<HTMLOListElement | null>(null);
  let shown = $derived(conversation.messages.slice(-SHOWN));

  // The newest message stays in view, as in a chat.
  $effect(() => {
    void shown.length;
    if (list) list.scrollTop = list.scrollHeight;
  });

  async function send(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (draft.trim() === '') return;
    sending = true;
    try {
      await conversation.say(draft);
      draft = '';
    } finally {
      sending = false;
    }
  }

  function time(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString(currentLocale(), {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
</script>

<SettingsSection
  title={i18n.t('zobel.bots.log')}
  description={i18n.t('zobel.bots.logHint')}
  headingId="zobel-bot-log"
>
  <ol class="bot-log" bind:this={list} aria-live="polite">
    {#each shown as item (item.id)}
      <li class={['entry', { own: item.is_own }]}>
        <span class="entry-time">{time(item.timestamp)}</span>
        {#if item.content.kind === 'message'}
          {#if item.is_own}
            <code class="entry-command">{item.content.body}</code>
          {:else}
            <div class="entry-body"><FormattedBody html={item.content.html} /></div>
          {/if}
        {:else if item.content.kind === 'image'}
          <MediaImage
            class="entry-image"
            source={item.content.source}
            alt={item.content.caption ?? item.content.filename}
            width={item.content.width ?? 256}
            height={item.content.height ?? 256}
            intrinsicWidth={item.content.width}
            intrinsicHeight={item.content.height}
            mime={item.content.mime}
            original
          />
        {:else if item.content.kind === 'unable_to_decrypt'}
          <p class="entry-note">{i18n.t('zobel.bots.undecryptable')}</p>
        {/if}
      </li>
    {:else}
      <li class="entry-note">{i18n.t('zobel.bots.logEmpty')}</li>
    {/each}
    {#if conversation.pending > 0}
      <li class="entry-note">{i18n.t('zobel.bots.waiting')}</li>
    {/if}
  </ol>

  <form class="bot-answer" onsubmit={send}>
    <TextInput
      bind:value={draft}
      placeholder={i18n.t('zobel.bots.answer')}
      aria-label={i18n.t('zobel.bots.answer')}
      autocomplete="off"
      spellcheck={false}
    />
    <Button type="submit" variant="primary" disabled={draft.trim() === '' || sending}>
      <PaperPlaneRightIcon aria-hidden="true" />
      {i18n.t('zobel.bots.send')}
    </Button>
  </form>
</SettingsSection>

<style>
  .bot-log {
    background: var(--surface-container);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: var(--space-200);
    list-style: none;
    margin: 0 0 var(--space-200);
    max-height: 28rem;
    overflow-y: auto;
    padding: var(--space-300);
  }

  .entry {
    display: flex;
    flex-direction: column;
    gap: var(--space-050);
    max-width: 100%;
  }

  .entry.own {
    align-items: flex-end;
  }

  .entry-time,
  .entry-note {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .entry-command {
    background: var(--primary-container, var(--bg-container-active));
    border-radius: var(--radius);
    overflow-wrap: anywhere;
    padding: var(--space-100) var(--space-200);
  }

  .entry-body {
    overflow-wrap: anywhere;
  }

  .entry :global(.entry-image) {
    max-width: min(18rem, 100%);
  }

  .bot-answer {
    display: flex;
    gap: var(--space-200);
  }
</style>
