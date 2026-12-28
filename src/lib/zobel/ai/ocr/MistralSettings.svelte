<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { currentLocale, i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import LinkButton from '#lib/ui/primitives/LinkButton.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import { PROVIDERS } from '../providers.js';
  import { aiSettings, updateAiSettings } from '../settings.svelte.js';
  import MistralAutoSettings from './MistralAutoSettings.svelte';
  import { ocrSearch, type MistralReview } from './search.svelte.js';

  const { running }: { running: boolean } = $props();
  const pageSize = 25;
  const keyUrl = PROVIDERS.mistral.keyUrl;
  const hasKey = $derived(!!aiSettings.keys.mistral?.trim());
  let review = $state.raw<MistralReview | null>(null);
  const selected = new SvelteSet<string>();
  let onlySelected = $state(false);
  let query = $state('');
  let limit = $state(pageSize);
  const filter = $derived(query.trim().toLowerCase());
  const files = $derived(
    review?.files.filter((file) =>
      onlySelected
        ? selected.has(file.key)
        : !filter ||
          file.filename.toLowerCase().includes(filter) ||
          file.room.toLowerCase().includes(filter)
    ) ?? []
  );

  function close() {
    review = null;
    selected.clear();
    onlySelected = false;
    query = '';
    limit = pageSize;
  }

  async function choose() {
    close();
    review = (await ocrSearch()?.reviewMistral()) ?? null;
  }

  function send() {
    const current = review;
    const selection = [...selected];
    close();
    void current?.submit(selection);
  }
</script>

<SettingsRow
  id="zobel-ocr-mistral-key"
  title={i18n.t('zobel.ocr.key')}
  description={i18n.t('zobel.ocr.keyHint')}
  wide
>
  <div class="key-field">
    <TextInput
      type="password"
      autocomplete="off"
      spellcheck={false}
      aria-label={i18n.t('zobel.ocr.key')}
      value={aiSettings.keys.mistral ?? ''}
      oninput={(event) => {
        if (running) ocrSearch()?.pause();
        updateAiSettings({ keys: { ...aiSettings.keys, mistral: event.currentTarget.value } });
      }}
    />
    {#if keyUrl}
      <LinkButton href={keyUrl} target="_blank" rel="noopener noreferrer" size="small">
        {i18n.t('zobel.ai.getKey')}
      </LinkButton>
    {/if}
  </div>
</SettingsRow>
<SettingsRow
  id="zobel-ocr-mistral"
  title={i18n.t('zobel.ocr.cloudTitle')}
  description={i18n.t('zobel.ocr.cloudHint')}
>
  {#if review?.current()}
    <Button size="small" onclick={close}>{i18n.t('zobel.organizer.cancel')}</Button>
  {:else}
    <Button size="small" disabled={running} onclick={choose}>{i18n.t('zobel.ocr.choose')}</Button>
  {/if}
</SettingsRow>
{#if review?.current()}
  <li class="settings-form">
    {#if review.files.length}
      {#if !onlySelected}
        <TextInput
          type="search"
          placeholder={i18n.t('zobel.ocr.filter')}
          aria-label={i18n.t('zobel.ocr.filter')}
          bind:value={query}
          oninput={() => (limit = pageSize)}
        />
      {/if}
      <div class="files">
        {#each files.slice(0, limit) as file (file.key)}
          <label>
            <input
              type="checkbox"
              checked={selected.has(file.key)}
              onchange={(event) => {
                if (event.currentTarget.checked) selected.add(file.key);
                else selected.delete(file.key);
              }}
            />
            <span>
              <bdi>{file.filename}</bdi>
              <small>
                {i18n.t(file.pdf ? 'zobel.ocr.pdf' : 'zobel.ocr.image')} · <bdi>{file.room}</bdi> · {new Date(
                  file.time
                ).toLocaleString(currentLocale())}
              </small>
            </span>
          </label>
        {:else}
          <span role="status">{i18n.t('zobel.ocr.noMatch')}</span>
        {/each}
        {#if limit < files.length}
          <Button size="small" onclick={() => (limit += pageSize)}>
            {i18n.t('zobel.ocr.more')}
          </Button>
        {/if}
      </div>
      {#if selected.size || onlySelected}
        <Button
          size="small"
          onclick={() => {
            onlySelected = !onlySelected;
            limit = pageSize;
          }}
        >
          {i18n.t(onlySelected ? 'zobel.ocr.showAll' : 'zobel.ocr.showSelected')}
        </Button>
      {/if}
      {#if !hasKey}<p class="settings-note">{i18n.t('zobel.ocr.needKey')}</p>{/if}
      <Button
        variant="primary"
        size="small"
        disabled={!selected.size || !hasKey || running}
        onclick={send}
      >
        {i18n.t('zobel.ocr.send', { count: selected.size })}
      </Button>
    {:else}
      <span role="status">{i18n.t('zobel.ocr.noFiles')}</span>
    {/if}
  </li>
{/if}
<MistralAutoSettings {hasKey} />

<style>
  .key-field {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    width: 100%;
  }

  .key-field :global(input) {
    flex: 1 1 10rem;
    min-width: 0;
  }

  .files {
    max-height: min(18rem, 40vh);
    overflow: auto;
    overscroll-behavior: contain;
  }

  label {
    align-items: center;
    cursor: pointer;
    display: flex;
    gap: var(--space-200);
    min-height: var(--target-hit);
    overflow-wrap: anywhere;
    padding: var(--space-100);
  }

  label:has(:checked) {
    background: var(--primary-container);
    color: var(--primary-on-container);
  }

  small {
    display: block;
    font-size: var(--font-size-small);
  }
</style>
