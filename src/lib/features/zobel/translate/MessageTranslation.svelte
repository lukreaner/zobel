<!--
  Under a message: its translation, a card like a voice message's transcript, or that it is
  being made (translations.svelte.ts). A voice message is translated by its transcript.
-->
<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
  import TranslateIcon from 'phosphor-svelte/lib/TranslateIcon';

  import type { TimelineItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { languageName } from '#lib/zobel/ai/languages.js';
  import { errorMessage } from '#lib/zobel/ai/messages.js';
  import {
    cancelTranslation,
    foldTranslation,
    forgetTranslation,
    translateMessage,
    translating,
    translationFailure,
    translationOf,
  } from '#lib/zobel/ai/translate/translations.svelte.js';

  import { messageText } from '../reminders/target';

  let { item }: { item: TimelineItemView } = $props();

  let eventId = $derived(item.event_id ?? '');
  let text = $derived(messageText(item));
  let translation = $derived(translationOf(eventId, text));
  let working = $derived(translating(eventId));
  let failure = $derived(translationFailure(eventId));
  let open = $derived(translation ? !translation.collapsed : false);
  const textId = $props.id();
</script>

{#if translation}
  <div class="zobel-translation">
    <button
      type="button"
      class="toggle"
      aria-expanded={open}
      aria-controls={textId}
      onclick={() => foldTranslation(eventId, open)}
    >
      <TranslateIcon aria-hidden="true" />
      <span>{i18n.t('zobel.translate.into', { language: languageName(translation.to) })}</span>
      <CaretDownIcon class={open ? 'caret open' : 'caret'} aria-hidden="true" />
    </button>
    {#if open}<p id={textId} dir="auto">{translation.text}</p>{/if}
  </div>
{:else if working}
  <div class="zobel-translation" role="status">
    <span class="state">{i18n.t('zobel.translate.working')}</span>
    <Button size="small" variant="ghost" onclick={() => cancelTranslation(eventId)}>
      {i18n.t('common.cancel')}
    </Button>
  </div>
{:else if failure}
  <div class="zobel-translation" role="alert">
    <span class="state failed">{errorMessage(failure)}</span>
    <Button size="small" variant="ghost" onclick={() => void translateMessage(eventId, text)}>
      {i18n.t('common.retry')}
    </Button>
    <Button size="small" variant="ghost" onclick={() => forgetTranslation(eventId)}>
      {i18n.t('common.dismiss')}
    </Button>
  </div>
{/if}

<style>
  .zobel-translation {
    align-items: center;
    align-self: flex-start;
    background: color-mix(in srgb, var(--bg-container-active) 65%, transparent);
    border-inline-start: 3px solid var(--primary-main);
    border-radius: calc(var(--zobel-bubble-radius, var(--radius)) * 0.6);
    box-sizing: border-box;
    color: var(--bg-on-container);
    display: flex;
    flex-wrap: wrap;
    margin-block-start: var(--space-100);
    margin-inline-start: var(--space-300);
    max-width: min(50rem, calc(100% - var(--space-300)));
    padding: var(--space-050) var(--space-300) var(--space-050) var(--space-200);
    text-align: start;
    width: fit-content;
  }

  :global(.message.layout-bubble.own.align-own) .zobel-translation {
    align-self: flex-end;
    margin-inline: 0 var(--space-300);
  }

  .toggle {
    align-items: center;
    background: none;
    border: 0;
    border-radius: var(--radius-pill);
    color: var(--surface-var-on-container);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-100);
    min-height: var(--control-height-small);
    padding: 0 var(--space-100);
  }

  .toggle:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
  }

  .toggle :global(.caret) {
    rotate: -90deg;
  }

  .toggle :global(.caret.open) {
    rotate: 0deg;
  }

  p {
    flex-basis: 100%;
    line-height: var(--line-height-body);
    margin: 0;
    overflow-wrap: anywhere;
    padding-block-end: var(--space-100);
    unicode-bidi: plaintext;
    user-select: text;
    white-space: pre-wrap;
  }

  .state {
    font-size: var(--font-size-small);
    margin-inline-end: var(--space-200);
  }

  .failed {
    color: var(--danger-main, inherit);
  }
</style>
