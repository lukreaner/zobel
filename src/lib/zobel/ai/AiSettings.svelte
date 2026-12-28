<!--
  Settings → AI, Zobel's own page. The first feature is speech to text for voice messages,
  by one of three ways: the system's recognizer, Whisper on the device, or a provider's API.
-->
<script lang="ts">
  import CloudIcon from 'phosphor-svelte/lib/CloudIcon';
  import CpuIcon from 'phosphor-svelte/lib/CpuIcon';
  import DeviceMobileIcon from 'phosphor-svelte/lib/DeviceMobileIcon';
  import ProhibitIcon from 'phosphor-svelte/lib/ProhibitIcon';

  import { i18n } from '#lib/i18n.js';
  import AppPageShell from '#lib/ui/primitives/AppPageShell.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import OptionCards from '#lib/ui/primitives/OptionCards.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import ApiSettings from './ApiSettings.svelte';
  import { LANGUAGES, languageName } from './languages.js';
  import {
    aiSettings,
    AUTO_TRANSCRIBE,
    engineAvailable,
    ENGINES,
    updateAiSettings,
    type AutoTranscribe,
    type Engine,
  } from './settings.svelte.js';
  import SystemSettings from './SystemSettings.svelte';
  import {
    enableTranscriptSync,
    setTranscriptSyncLimit,
    SYNC_LIMITS_KB,
    DEFAULT_SYNC_LIMIT,
    transcriptSync,
    forgetAllTranscripts,
    transcriptCount,
  } from './transcripts.svelte.js';
  import TranslationSettings from './translate/TranslationSettings.svelte';
  import OcrSettings from './ocr/OcrSettings.svelte';
  import ImageSettings from './vision/ImageSettings.svelte';
  import WhisperSettings from './WhisperSettings.svelte';

  const ICONS = { off: ProhibitIcon, system: DeviceMobileIcon, whisper: CpuIcon, api: CloudIcon };

  let options = $derived(
    ENGINES.map((engine: Engine) => {
      const available = engineAvailable(engine);
      return {
        value: engine,
        label: i18n.t(`zobel.ai.engines.${engine}`),
        hint: available
          ? i18n.t(`zobel.ai.engines.${engine}Hint`)
          : i18n.t(engine === 'system' ? 'zobel.ai.onlyAndroid' : 'zobel.ai.onlyApp'),
        icon: ICONS[engine],
        disabled: !available,
      };
    })
  );
  let engine = $derived(engineAvailable(aiSettings.engine) ? aiSettings.engine : 'off');
  let stored = $derived(transcriptCount());
  let confirmingClear = $state(false);
</script>

<AppPageShell maxWidth="56rem" title={i18n.t('zobel.ai.title')} density="compact">
  <SettingsSection
    title={i18n.t('zobel.ai.speechToText')}
    description={i18n.t('zobel.ai.speechToTextHint')}
    headingId="zobel-ai-speech"
  >
    <ul class="settings-rows">
      <li class="settings-form">
        <OptionCards
          label={i18n.t('zobel.ai.speechToText')}
          {options}
          value={engine}
          onSelect={(value) => updateAiSettings({ engine: value })}
        />
      </li>
      {#if engine !== 'off' || aiSettings.dictation}
        <SettingsRow
          id="zobel-ai-language"
          title={i18n.t('zobel.ai.language')}
          description={engine === 'system'
            ? i18n.t('zobel.ai.languageSystemHint')
            : i18n.t('zobel.ai.languageHint')}
        >
          <Select
            value={aiSettings.language}
            aria-label={i18n.t('zobel.ai.language')}
            items={[
              { value: 'auto', label: i18n.t('zobel.ai.languageAuto') },
              ...LANGUAGES.map((code) => ({ value: code, label: languageName(code) })),
            ]}
            onValueChange={(value) => updateAiSettings({ language: value })}
          />
        </SettingsRow>
      {/if}
      {#if engine !== 'off'}
        <SettingsRow
          id="zobel-ai-auto"
          title={i18n.t('zobel.ai.autoTranscribe')}
          description={i18n.t('zobel.ai.autoTranscribeHint')}
        >
          <Select
            value={aiSettings.autoTranscribe}
            aria-label={i18n.t('zobel.ai.autoTranscribe')}
            items={AUTO_TRANSCRIBE.map((value) => ({
              value,
              label: i18n.t(`zobel.ai.auto.${value}`),
            }))}
            onValueChange={(value) => updateAiSettings({ autoTranscribe: value as AutoTranscribe })}
          />
        </SettingsRow>
      {/if}
    </ul>
  </SettingsSection>

  {#if engineAvailable('whisper')}
    <ul class="settings-rows">
      <SettingsRow
        id="zobel-dictation"
        title={i18n.t('zobel.ai.dictation')}
        description={i18n.t('zobel.ai.dictationHint')}
      >
        <Switch
          label={i18n.t('zobel.ai.dictation')}
          checked={aiSettings.dictation}
          onCheckedChange={(dictation) => updateAiSettings({ dictation })}
        />
      </SettingsRow>
    </ul>
  {/if}
  {#if engine === 'whisper' || (aiSettings.dictation && engineAvailable('whisper'))}
    <SettingsSection
      title={i18n.t('zobel.ai.whisperModels')}
      description={i18n.t('zobel.ai.whisperModelsHint')}
      headingId="zobel-ai-whisper"
    >
      <ul class="settings-rows"><WhisperSettings /></ul>
    </SettingsSection>
  {/if}
  {#if engine === 'system'}
    <SettingsSection
      title={i18n.t('zobel.ai.engines.system')}
      description={i18n.t('zobel.ai.systemHint')}
      headingId="zobel-ai-system-section"
    >
      <ul class="settings-rows"><SystemSettings /></ul>
    </SettingsSection>
  {:else if engine === 'api' || aiSettings.translator === 'api'}
    <SettingsSection
      title={i18n.t('zobel.ai.engines.api')}
      description={i18n.t('zobel.ai.apiHint')}
      headingId="zobel-ai-api"
    >
      <ul class="settings-rows"><ApiSettings /></ul>
    </SettingsSection>
  {/if}

  <SettingsSection title={i18n.t('zobel.ai.transcripts')} headingId="zobel-ai-transcripts">
    <ul class="settings-rows">
      <SettingsRow
        id="zobel-transcript-sync"
        title={i18n.t('zobel.ai.sync')}
        description={i18n.t('zobel.ai.syncHint')}
      >
        <Switch
          label={i18n.t('zobel.ai.sync')}
          checked={transcriptSync.enabled}
          onCheckedChange={(enabled) => {
            confirmingClear = false;
            enableTranscriptSync(enabled);
          }}
        />
      </SettingsRow>
      {#if transcriptSync.enabled}
        <SettingsRow
          id="zobel-transcript-limit"
          title={i18n.t('zobel.ai.syncLimit')}
          description={i18n.t('zobel.ai.syncLimitHint')}
        >
          <Select
            value={String(transcriptSync.limitKb)}
            aria-label={i18n.t('zobel.ai.syncLimit')}
            items={SYNC_LIMITS_KB.map((limit) => ({
              value: String(limit),
              label:
                limit === DEFAULT_SYNC_LIMIT
                  ? i18n.t('zobel.ai.syncLimitDefault', { limit })
                  : `${limit} kB`,
            }))}
            onValueChange={(value) => setTranscriptSyncLimit(Number(value))}
          />
        </SettingsRow>
      {/if}
      {#if transcriptSync.enabled && transcriptSync.status !== 'idle'}
        <li class="settings-form">
          <span role="status">
            {i18n.t(`zobel.ai.syncStatus.${transcriptSync.status}`, {
              limit: transcriptSync.limitKb,
            })}
          </span>
        </li>
      {/if}
      <SettingsRow
        id="zobel-ai-forget"
        title={i18n.t(
          transcriptSync.enabled ? 'zobel.ai.forgetSynced' : 'zobel.ai.forgetTranscripts'
        )}
        description={i18n.t('zobel.ai.forgetTranscriptsHint', { count: stored })}
      >
        {#if transcriptSync.enabled && confirmingClear}
          <Button size="small" onclick={() => (confirmingClear = false)}>
            {i18n.t('zobel.ai.keep')}
          </Button>
          <Button
            size="small"
            variant="danger"
            onclick={() => {
              confirmingClear = false;
              forgetAllTranscripts();
            }}
          >
            {i18n.t('zobel.ai.confirmClear')}
          </Button>
        {:else}
          <Button
            size="small"
            disabled={stored === 0}
            onclick={() => {
              if (transcriptSync.enabled) confirmingClear = true;
              else forgetAllTranscripts();
            }}
          >
            {i18n.t('zobel.ai.forget')}
          </Button>
        {/if}
      </SettingsRow>
    </ul>
  </SettingsSection>
  <TranslationSettings />
  <ImageSettings />
  <OcrSettings />
</AppPageShell>
