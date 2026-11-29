<!--
  Whisper's models: how much memory the device has free, what each model needs, and
  downloading, choosing and deleting them.
-->
<script lang="ts">
  import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
  import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';

  import { i18n } from '#lib/i18n.js';
  import { formatByteSize } from '#lib/ui/byte-size.js';
  import Alert from '#lib/ui/primitives/Alert.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import Progress from '#lib/ui/primitives/Progress.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';

  import { errorMessage } from './messages.js';
  import {
    aiStatus,
    cancelWhisperDownload,
    deleteWhisperModel,
    type AiStatus,
    type WhisperModel,
  } from './native.js';
  import { aiSettings, updateAiSettings } from './settings.svelte.js';
  import { downloadFailureOf, downloadOf, startDownload } from './whisper-downloads.svelte.js';
  import { memoryFit } from './memory.js';
  import { TranscriptionError } from './errors.js';

  let status = $state<AiStatus | null>(null);
  let loadError = $state<TranscriptionError | null>(null);
  let confirmingDelete = $state<string | null>(null);

  async function refresh(): Promise<void> {
    try {
      status = await aiStatus();
      loadError = null;
    } catch (error) {
      loadError =
        error instanceof TranscriptionError
          ? error
          : new TranscriptionError('internal', String(error));
    }
  }

  $effect(() => {
    void refresh();
    // Free memory changes while the page is open; a cheap read of /proc/meminfo.
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  });

  function download(model: WhisperModel): void {
    void startDownload(model.id, model.bytes, () => {
      void refresh().then(() => {
        const ready = status?.whisper.models.find((entry) => entry.id === model.id)?.downloaded;
        const chosen = status?.whisper.models.find((entry) => entry.id === aiSettings.whisperModel);
        // The first model downloaded is the one used.
        if (ready && !chosen?.downloaded) updateAiSettings({ whisperModel: model.id });
      });
    });
  }

  async function remove(model: WhisperModel): Promise<void> {
    confirmingDelete = null;
    try {
      await deleteWhisperModel(model.id);
    } finally {
      await refresh();
    }
    if (aiSettings.whisperModel === model.id) {
      const other = status?.whisper.models.find((entry) => entry.downloaded);
      if (other) updateAiSettings({ whisperModel: other.id });
    }
  }

  let memory = $derived(status?.memory ?? null);
</script>

{#if loadError}
  <li class="settings-form"><Alert variant="critical">{errorMessage(loadError)}</Alert></li>
{:else if status}
  {#if status.whisper.unsupported}
    <li class="settings-form">
      <Alert variant="warning">{i18n.t('zobel.ai.whisperUnsupported')}</Alert>
    </li>
  {/if}
  <SettingsRow
    id="zobel-ai-memory"
    title={i18n.t('zobel.ai.memory')}
    description={memory
      ? i18n.t('zobel.ai.memoryFree', {
          free: formatByteSize(memory.availableBytes),
          total: formatByteSize(memory.totalBytes),
        })
      : i18n.t('zobel.ai.memoryUnknown')}
  >
    {#if memory}
      <span class="memory-bar">
        <Progress
          value={Math.round((1 - memory.availableBytes / memory.totalBytes) * 100)}
          label={i18n.t('zobel.ai.memoryUsed')}
        />
      </span>
    {/if}
  </SettingsRow>
  {#each status.whisper.models as model (model.id)}
    {@const progress = downloadOf(model.id)}
    {@const failure = downloadFailureOf(model.id)}
    {@const fit = memoryFit(model.ramBytes, memory)}
    {@const selected = aiSettings.whisperModel === model.id && model.downloaded}
    <SettingsRow id={`zobel-ai-model-${model.id}`} class={['whisper-model', { selected }]}>
      {#snippet copy()}
        <div class="model-copy">
          <span class="model-name">
            {i18n.t(`zobel.ai.models.${model.id}.name`)}
            {#if selected}<span class="model-badge">{i18n.t('zobel.ai.inUse')}</span>{/if}
          </span>
          <span class="model-hint">{i18n.t(`zobel.ai.models.${model.id}.hint`)}</span>
          <span class="model-numbers">
            {i18n.t('zobel.ai.modelNumbers', {
              size: formatByteSize(model.bytes),
              ram: formatByteSize(model.ramBytes),
            })}
          </span>
          {#if fit === 'tight'}
            <span class="model-warning">{i18n.t('zobel.ai.memoryTight')}</span>
          {:else if fit === 'too-much'}
            <span class="model-warning">{i18n.t('zobel.ai.memoryTooMuch')}</span>
          {/if}
          {#if progress}
            <span class="model-progress">
              <Progress
                value={progress.total > 0
                  ? Math.round((progress.received / progress.total) * 100)
                  : null}
                label={i18n.t('zobel.ai.downloading')}
              />
              <span class="model-numbers">
                {i18n.t('zobel.ai.downloadProgress', {
                  received: formatByteSize(progress.received),
                  total: formatByteSize(progress.total),
                })}
              </span>
            </span>
          {/if}
          {#if failure}<span class="model-warning">{errorMessage(failure)}</span>{/if}
        </div>
      {/snippet}
      <div class="model-actions">
        {#if progress}
          <IconButton
            variant="ghost"
            size="small"
            label={i18n.t('zobel.ai.cancelDownload')}
            onclick={() => void cancelWhisperDownload(model.id)}
          >
            <XIcon />
          </IconButton>
        {:else if model.downloaded}
          {#if !selected}
            <Button size="small" onclick={() => updateAiSettings({ whisperModel: model.id })}>
              {i18n.t('zobel.ai.use')}
            </Button>
          {/if}
          {#if confirmingDelete === model.id}
            <Button size="small" variant="danger" onclick={() => void remove(model)}>
              {i18n.t('zobel.ai.confirmDelete')}
            </Button>
          {:else}
            <IconButton
              variant="ghost"
              size="small"
              label={i18n.t('zobel.ai.deleteModel')}
              onclick={() => (confirmingDelete = model.id)}
            >
              <TrashIcon />
            </IconButton>
          {/if}
        {:else}
          <Button
            size="small"
            disabled={status.whisper.unsupported !== null}
            onclick={() => download(model)}
          >
            <DownloadSimpleIcon aria-hidden="true" />
            {model.partialBytes > 0
              ? i18n.t('zobel.ai.resumeDownload')
              : i18n.t('zobel.ai.download')}
          </Button>
        {/if}
      </div>
    </SettingsRow>
  {/each}
{/if}

<style>
  .memory-bar {
    display: block;
    inline-size: 8rem;
  }

  .model-copy {
    display: flex;
    flex-direction: column;
    gap: var(--space-050, 2px);
    min-width: 0;
  }

  .model-name {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    font-weight: var(--font-weight-medium, 500);
    gap: var(--space-100);
  }

  .model-badge {
    background: var(--primary-container);
    border-radius: var(--radius-pill, 999px);
    color: var(--primary-on-container, var(--primary-main));
    font-size: var(--font-size-small);
    font-weight: normal;
    padding: 0 var(--space-150, 6px);
  }

  .model-hint,
  .model-numbers {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .model-warning {
    color: var(--warning-main, var(--danger-main));
    font-size: var(--font-size-small);
  }

  .model-progress {
    display: flex;
    flex-direction: column;
    gap: var(--space-050, 2px);
    margin-top: var(--space-100);
  }

  .model-actions {
    align-items: center;
    display: flex;
    gap: var(--space-100);
  }
</style>
