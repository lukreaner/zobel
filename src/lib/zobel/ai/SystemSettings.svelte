<!-- Android's own speech recognizer: whether the language is installed, and installing it. -->
<script lang="ts">
  import { currentLocale, i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';

  import { TranscriptionError } from './errors.js';
  import { languageName } from './languages.js';
  import { errorMessage } from './messages.js';
  import { downloadSystemLanguage, systemStatus, type SystemStatus } from './native.js';
  import { aiSettings } from './settings.svelte.js';

  let status = $state<SystemStatus | null>(null);
  let failure = $state<TranscriptionError | null>(null);
  let downloading = $state(false);
  let wanted = $derived(aiSettings.language === 'auto' ? currentLocale() : aiSettings.language);

  async function refresh(language: string): Promise<void> {
    try {
      status = await systemStatus(language);
      failure = null;
    } catch (error) {
      failure =
        error instanceof TranscriptionError
          ? error
          : new TranscriptionError('internal', String(error));
    }
  }

  $effect(() => {
    void refresh(wanted);
  });

  async function download(): Promise<void> {
    downloading = true;
    try {
      await downloadSystemLanguage(status?.language ?? wanted);
    } catch (error) {
      failure =
        error instanceof TranscriptionError
          ? error
          : new TranscriptionError('download', String(error));
    } finally {
      downloading = false;
      await refresh(wanted);
    }
  }

  let description = $derived.by(() => {
    if (failure) return errorMessage(failure);
    if (!status) return i18n.t('zobel.ai.systemChecking');
    const name = languageName(status.language ?? wanted);
    switch (status.status) {
      case 'available':
        return i18n.t('zobel.ai.systemAvailable', { language: name });
      case 'downloadable':
        return i18n.t('zobel.ai.systemDownloadable', { language: name });
      case 'downloading':
        return i18n.t('zobel.ai.systemDownloading', { language: name });
      case 'unavailable':
        return status.reason === 'android_version'
          ? i18n.t('zobel.ai.systemOldAndroid')
          : status.reason === 'language'
            ? i18n.t('zobel.ai.systemNoLanguage', { language: name })
            : i18n.t('zobel.ai.systemMissing');
    }
  });
</script>

<SettingsRow id="zobel-ai-system" title={i18n.t('zobel.ai.systemLanguagePack')} {description}>
  {#if status?.status === 'downloadable'}
    <Button size="small" loading={downloading} onclick={() => void download()}>
      {i18n.t('zobel.ai.download')}
    </Button>
  {:else if status?.status === 'downloading' || failure}
    <Button size="small" onclick={() => void refresh(wanted)}>
      {i18n.t('zobel.ai.checkAgain')}
    </Button>
  {/if}
</SettingsRow>
