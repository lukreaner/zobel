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
  import Select from '#lib/ui/primitives/Select.svelte';
  import { languageName } from '#lib/zobel/ai/languages.js';
  import { errorMessage } from '#lib/zobel/ai/messages.js';
  import { aiSettings } from '#lib/zobel/ai/settings.svelte.js';
  import { DETECTED } from '#lib/zobel/ai/translate/device/detect-language.js';
  import {
    cancelDownload,
    deviceModels,
    downloadLanguages,
  } from '#lib/zobel/ai/translate/device/languages.svelte.js';
  import {
    cancelTranslation,
    foldTranslation,
    forgetTranslation,
    neededFor,
    targetLanguage,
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
  let needed = $derived(neededFor(eventId));
  let onDevice = $derived(aiSettings.translator === 'device');
  /** This message asked for the download that runs. */
  let downloading = $state(false);
  let sources = $derived(
    DETECTED.filter((code) => code !== targetLanguage())
      .map((code) => ({ value: code, label: languageName(code) }))
      .sort((a, b) => a.label.localeCompare(b.label))
  );
  const textId = $props.id();

  async function download(from: string, keys: string[]): Promise<void> {
    downloading = true;
    const done = await downloadLanguages(keys);
    downloading = false;
    if (done) await translateMessage(eventId, text, from);
  }

  const megabytes = (bytes: number): number => Math.max(1, Math.round(bytes / 1e6));
</script>

{#snippet source(value: string)}
  <span class="source">
    <Select
      {value}
      items={sources}
      aria-label={i18n.t('zobel.translate.from')}
      placeholder={i18n.t('zobel.translate.from')}
      onValueChange={(from: string) => void translateMessage(eventId, text, from)}
    />
  </span>
{/snippet}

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
    {#if open}
      {#if onDevice && translation.from}{@render source(translation.from)}{/if}
      <p id={textId} dir="auto">{translation.text}</p>
    {/if}
  </div>
{:else if working}
  <div class="zobel-translation" role="status">
    <span class="state">{i18n.t('zobel.translate.working')}</span>
    <Button size="small" variant="ghost" onclick={() => cancelTranslation(eventId)}>
      {i18n.t('common.cancel')}
    </Button>
  </div>
{:else if needed}
  <div class="zobel-translation" role="status">
    {#if downloading}
      <span class="state">
        {i18n.t('zobel.translate.downloading', { percent: deviceModels.percent })}
      </span>
      <Button size="small" variant="ghost" onclick={cancelDownload}>
        {i18n.t('common.cancel')}
      </Button>
    {:else}
      {@render source(needed.from)}
      <span class="state">
        {i18n.t(deviceModels.failed ? 'zobel.translate.downloadFailed' : 'zobel.translate.needs', {
          from: languageName(needed.from),
          to: languageName(targetLanguage()),
          size: megabytes(needed.size ?? 0),
        })}
      </span>
      <Button
        size="small"
        disabled={deviceModels.downloading}
        onclick={() => void download(needed.from, needed.keys)}
      >
        {i18n.t('zobel.translate.download')}
      </Button>
      <Button size="small" variant="ghost" onclick={() => forgetTranslation(eventId)}>
        {i18n.t('common.dismiss')}
      </Button>
    {/if}
  </div>
{:else if failure}
  <div class="zobel-translation" role="alert">
    <span class="state failed">
      {failure.code === 'language' ? i18n.t('zobel.translate.unknown') : errorMessage(failure)}
    </span>
    {#if onDevice}{@render source('')}{/if}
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

  .source {
    display: inline-flex;
    font-size: var(--font-size-small);
    margin-block: var(--space-100);
    margin-inline-end: var(--space-200);
  }

  .failed {
    color: var(--danger-main, inherit);
  }
</style>
