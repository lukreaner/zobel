<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import MistralSettings from './MistralSettings.svelte';
  import { SYNC_LIMITS } from './index';
  import { models, type Model } from './models';
  import { ocr, ocrSearch } from './search.svelte.js';

  const running = $derived(ocr.status === 'scanning' || ocr.status === 'indexing');
  const cloud = $derived(ocr.model === 'mistral');
  const installed = $derived(ocr.model !== 'mistral' && ocr.installed.includes(ocr.model));
  let confirming = $state(false);
</script>

<SettingsSection
  title={i18n.t('zobel.ocr.title')}
  description={i18n.t('zobel.ocr.description')}
  headingId="zobel-ocr-search"
>
  <ul class="settings-rows">
    <SettingsRow id="zobel-ocr" title={i18n.t('zobel.ocr.enable')}>
      <Switch
        label={i18n.t('zobel.ocr.enable')}
        checked={ocr.enabled}
        onCheckedChange={(enabled) => {
          confirming = false;
          ocrSearch()?.update({ enabled });
        }}
      />
    </SettingsRow>
    {#if ocr.enabled}
      <SettingsRow
        id="zobel-ocr-model"
        title={i18n.t('zobel.ocr.model')}
        description={i18n.t('zobel.ocr.modelHint')}
      >
        <Select
          aria-label={i18n.t('zobel.ocr.model')}
          value={ocr.model}
          items={models.map((value) => ({ value, label: i18n.t(`zobel.ocr.${value}`) }))}
          disabled={!ocr.ready || running || ocr.downloading}
          onValueChange={(model) => ocrSearch()?.update({ model: model as Model })}
        />
      </SettingsRow>
      {#if cloud}
        {#if ocr.ready}<MistralSettings {running} />{/if}
      {:else}
        <SettingsRow
          id="zobel-ocr-download"
          title={i18n.t('zobel.ocr.languages')}
          description={i18n.t('zobel.ocr.languageHint')}
        >
          {#if ocr.downloading}
            <span role="status">{ocr.progress}%</span>
            <Button size="small" onclick={() => ocrSearch()?.cancelDownload()}>
              {i18n.t('zobel.ai.cancelDownload')}
            </Button>
          {:else if installed}
            <span>{i18n.t('zobel.vision.installed')}</span>
          {:else}
            <Button
              size="small"
              disabled={!ocr.ready || running}
              onclick={() => void ocrSearch()?.install()}
            >
              {i18n.t('zobel.ai.download')}
            </Button>
          {/if}
        </SettingsRow>
      {/if}
      <SettingsRow id="zobel-ocr-index" title={i18n.t('zobel.ocr.count', { count: ocr.count })}>
        {#snippet description()}
          <span role="status">
            {i18n.t(`zobel.ocr.status.${ocr.status}`, {
              total: ocr.total,
              done: ocr.done,
              skipped: ocr.skipped,
            })}
          </span>
        {/snippet}
        {#if running}
          <Button size="small" onclick={() => ocrSearch()?.pause()}>
            {i18n.t('zobel.vision.pause')}
          </Button>
        {:else}
          <Button
            size="small"
            disabled={ocr.downloading || !ocr.ready}
            onclick={() => void ocrSearch()?.run()}
          >
            {i18n.t(
              cloud
                ? 'zobel.ocr.localOnly'
                : installed
                  ? 'zobel.vision.start'
                  : 'zobel.ocr.documentsOnly'
            )}
          </Button>
        {/if}
      </SettingsRow>
      <li class="settings-form">{i18n.t(cloud ? 'zobel.ocr.cloudLimits' : 'zobel.ocr.limits')}</li>
      <SettingsRow
        id="zobel-ocr-sync"
        title={i18n.t('zobel.ocr.sync')}
        description={i18n.t('zobel.ocr.syncHint')}
      >
        <Switch
          label={i18n.t('zobel.ocr.sync')}
          checked={ocr.sync}
          onCheckedChange={(sync) => {
            confirming = false;
            ocrSearch()?.update({ sync });
          }}
        />
      </SettingsRow>
      {#if ocr.sync}
        <SettingsRow
          id="zobel-ocr-limit"
          title={i18n.t('zobel.ocr.syncLimit')}
          description={i18n.t('zobel.vision.shareHint')}
        >
          <Select
            aria-label={i18n.t('zobel.ocr.syncLimit')}
            value={String(ocr.limit)}
            items={SYNC_LIMITS.map((limit) => ({ value: String(limit), label: limit + ' kB' }))}
            disabled={!ocr.ready}
            onValueChange={(value) => ocrSearch()?.setLimit(Number(value))}
          />
        </SettingsRow>
        {#if ocr.syncStatus !== 'idle'}
          <li class="settings-form">
            <span role="status">
              {i18n.t(`zobel.ocr.syncStatus.${ocr.syncStatus}`, { limit: ocr.limit })}
            </span>
          </li>
        {/if}
      {/if}
      {#if ocr.processed > 0}
        <SettingsRow
          id="zobel-ocr-clear"
          title={i18n.t(ocr.sync ? 'zobel.ocr.clearSynced' : 'zobel.ocr.clear')}
        >
          {#if confirming}
            <Button size="small" onclick={() => (confirming = false)}>
              {i18n.t('zobel.ai.keep')}
            </Button>
            <Button
              size="small"
              variant="danger"
              onclick={() => {
                confirming = false;
                ocrSearch()?.clear();
              }}
            >
              {i18n.t(ocr.sync ? 'zobel.ai.confirmClear' : 'zobel.ai.confirmDelete')}
            </Button>
          {:else}
            <Button size="small" onclick={() => (confirming = true)}>
              {i18n.t('zobel.ai.forget')}
            </Button>
          {/if}
        </SettingsRow>
      {/if}
      {#if !cloud && ocr.installed.length}
        <SettingsRow id="zobel-ocr-remove" title={i18n.t('zobel.ocr.remove')}>
          <Button
            size="small"
            disabled={running || ocr.downloading}
            onclick={() => void ocrSearch()?.remove()}
          >
            {i18n.t('zobel.ai.forget')}
          </Button>
        </SettingsRow>
      {/if}
    {/if}
  </ul>
</SettingsSection>
