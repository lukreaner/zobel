<!-- A provider's API: which provider, the key, the model and, for a custom one, its URL. -->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import LinkButton from '#lib/ui/primitives/LinkButton.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';

  import { PROVIDER_IDS, PROVIDERS, type ProviderId } from './providers.js';
  import { aiSettings, updateAiSettings } from './settings.svelte.js';

  let provider = $derived(PROVIDERS[aiSettings.provider]);
  const modelsId = $props.id();

  function setKey(value: string): void {
    updateAiSettings({ keys: { ...aiSettings.keys, [aiSettings.provider]: value } });
  }

  function setModel(value: string): void {
    updateAiSettings({ models: { ...aiSettings.models, [aiSettings.provider]: value } });
  }
</script>

<SettingsRow id="zobel-ai-provider" title={i18n.t('zobel.ai.provider')}>
  <Select
    value={aiSettings.provider}
    aria-label={i18n.t('zobel.ai.provider')}
    items={PROVIDER_IDS.map((id) => ({
      value: id,
      label: id === 'custom' ? i18n.t('zobel.ai.customProvider') : PROVIDERS[id].name,
    }))}
    onValueChange={(value) => updateAiSettings({ provider: value as ProviderId })}
  />
</SettingsRow>
{#if aiSettings.provider === 'custom'}
  <SettingsRow
    id="zobel-ai-base-url"
    title={i18n.t('zobel.ai.baseUrl')}
    description={i18n.t('zobel.ai.baseUrlHint')}
    wide
  >
    <TextInput
      type="url"
      inputmode="url"
      autocomplete="off"
      spellcheck={false}
      placeholder="https://example.org/v1"
      aria-label={i18n.t('zobel.ai.baseUrl')}
      value={aiSettings.baseUrl}
      oninput={(event) => updateAiSettings({ baseUrl: event.currentTarget.value })}
    />
  </SettingsRow>
{/if}
<SettingsRow
  id="zobel-ai-key"
  title={i18n.t('zobel.ai.apiKey')}
  description={aiSettings.provider === 'custom'
    ? i18n.t('zobel.ai.apiKeyOptional')
    : i18n.t('zobel.ai.apiKeyHint')}
  wide
>
  <div class="key-field">
    <TextInput
      type="password"
      autocomplete="off"
      spellcheck={false}
      aria-label={i18n.t('zobel.ai.apiKey')}
      value={aiSettings.keys[aiSettings.provider] ?? ''}
      oninput={(event) => setKey(event.currentTarget.value)}
    />
    {#if provider.keyUrl}
      <LinkButton href={provider.keyUrl} target="_blank" rel="noopener noreferrer" size="small">
        {i18n.t('zobel.ai.getKey')}
      </LinkButton>
    {/if}
  </div>
</SettingsRow>
{#if aiSettings.engine === 'api'}
  <SettingsRow
    id="zobel-ai-model"
    title={i18n.t('zobel.ai.apiModel')}
    description={i18n.t('zobel.ai.apiModelHint', { model: provider.defaultModel })}
    wide
  >
    <TextInput
      autocomplete="off"
      spellcheck={false}
      list={modelsId}
      placeholder={provider.defaultModel}
      aria-label={i18n.t('zobel.ai.apiModel')}
      value={aiSettings.models[aiSettings.provider] ?? ''}
      oninput={(event) => setModel(event.currentTarget.value)}
    />
    <datalist id={modelsId}>
      {#each provider.models as model (model)}<option value={model}></option>{/each}
    </datalist>
  </SettingsRow>
{/if}
<li class="settings-form privacy-note">
  {i18n.t(aiSettings.engine === 'api' ? 'zobel.ai.apiPrivacy' : 'zobel.translate.privacy', {
    provider: aiSettings.provider === 'custom' ? i18n.t('zobel.ai.customProvider') : provider.name,
  })}
</li>

<style>
  .key-field {
    align-items: center;
    display: flex;
    gap: var(--space-200);
    width: 100%;
  }

  .privacy-note {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    list-style: none;
  }
</style>
