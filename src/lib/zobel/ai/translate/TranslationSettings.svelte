<!-- Settings → AI: what translates messages, into which language, and whether devices share it. -->
<script lang="ts">
  import CloudIcon from 'phosphor-svelte/lib/CloudIcon';
  import CpuIcon from 'phosphor-svelte/lib/CpuIcon';
  import ProhibitIcon from 'phosphor-svelte/lib/ProhibitIcon';

  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import OptionCards from '#lib/ui/primitives/OptionCards.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';

  import { sealing } from '../../sealing.svelte.js';
  import { LANGUAGES, languageName } from '../languages.js';
  import { PROVIDERS } from '../providers.js';
  import {
    aiSettings,
    TRANSLATORS,
    updateAiSettings,
    type Translator,
  } from '../settings.svelte.js';
  import DeviceLanguages from './DeviceLanguages.svelte';
  import {
    enableTranslationSync,
    forgetTranslations,
    translationCount,
    translationSync,
  } from './translations.svelte.js';

  const ICONS = { off: ProhibitIcon, device: CpuIcon, api: CloudIcon };
  const modelsId = $props.id();
  let models = $derived(PROVIDERS[aiSettings.provider].textModels);
  let stored = $derived(translationCount());
</script>

<SettingsSection
  title={i18n.t('zobel.translate.title')}
  description={i18n.t('zobel.translate.hint')}
  headingId="zobel-ai-translate"
>
  <ul class="settings-rows">
    <li class="settings-form">
      <OptionCards
        label={i18n.t('zobel.translate.title')}
        options={TRANSLATORS.map((translator: Translator) => ({
          value: translator,
          label: i18n.t(`zobel.translate.engines.${translator}`),
          hint: i18n.t(`zobel.translate.engines.${translator}Hint`),
          icon: ICONS[translator],
        }))}
        value={aiSettings.translator}
        onSelect={(translator) => updateAiSettings({ translator })}
      />
    </li>
    {#if aiSettings.translator !== 'off'}
      <SettingsRow id="zobel-translate-to" title={i18n.t('zobel.translate.to')}>
        <Select
          value={aiSettings.translateTo}
          aria-label={i18n.t('zobel.translate.to')}
          items={[
            { value: 'auto', label: i18n.t('zobel.translate.toApp') },
            ...LANGUAGES.map((code) => ({ value: code, label: languageName(code) })),
          ]}
          onValueChange={(translateTo) => updateAiSettings({ translateTo })}
        />
      </SettingsRow>
    {/if}
    {#if aiSettings.translator === 'device'}<DeviceLanguages />{/if}
    {#if aiSettings.translator === 'api'}
      <SettingsRow
        id="zobel-translate-model"
        title={i18n.t('zobel.translate.model')}
        description={i18n.t('zobel.translate.modelHint')}
        wide
      >
        <TextInput
          autocomplete="off"
          spellcheck={false}
          list={modelsId}
          placeholder={models[0] ?? ''}
          aria-label={i18n.t('zobel.translate.model')}
          value={aiSettings.textModels[aiSettings.provider] ?? ''}
          oninput={(event) =>
            updateAiSettings({
              textModels: {
                ...aiSettings.textModels,
                [aiSettings.provider]: event.currentTarget.value,
              },
            })}
        />
        <datalist id={modelsId}>
          {#each models as model (model)}<option value={model}></option>{/each}
        </datalist>
      </SettingsRow>
    {/if}
    {#if aiSettings.translator !== 'off' || stored > 0}
      <SettingsRow
        id="zobel-translate-sync"
        title={i18n.t('zobel.translate.sync')}
        description={i18n.t(
          sealing.possible ? 'zobel.translate.syncHint' : 'zobel.ai.syncStatus.locked'
        )}
      >
        <Switch
          label={i18n.t('zobel.translate.sync')}
          checked={translationSync.enabled}
          onCheckedChange={enableTranslationSync}
        />
      </SettingsRow>
      <SettingsRow
        id="zobel-translate-forget"
        title={i18n.t('zobel.translate.forget')}
        description={i18n.t('zobel.translate.forgetHint', { count: stored })}
      >
        <Button size="small" disabled={stored === 0} onclick={forgetTranslations}>
          {i18n.t('zobel.ai.forget')}
        </Button>
      </SettingsRow>
    {/if}
  </ul>
</SettingsSection>
