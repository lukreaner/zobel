<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import { imageSearch, vision } from './search.svelte.js';
  import { sensitivities, type Options } from './settings';
  import { SHARE_COUNTS } from './vectors';
  import type { Encoder } from './models';

  const models: Encoder[] = ['text', 'image'];
  const controls = ['automatic', 'charging', 'wifi'] as const;
  const running = $derived(vision.status === 'scanning' || vision.status === 'indexing');
  let confirming = $state(false);
</script>

<SettingsSection
  title={i18n.t('zobel.vision.title')}
  description={i18n.t('zobel.vision.hint')}
  headingId="zobel-image-search"
>
  <ul class="settings-rows">
    <SettingsRow id="zobel-vision" title={i18n.t('zobel.vision.enable')}>
      <Switch
        label={i18n.t('zobel.vision.enable')}
        checked={vision.enabled}
        onCheckedChange={(enabled) => {
          confirming = false;
          imageSearch()?.update({ enabled });
        }}
      />
    </SettingsRow>
    {#if vision.enabled}
      {#each models as kind (kind)}
        <SettingsRow
          id={'zobel-model-' + kind}
          title={i18n.t(`zobel.vision.${kind}`)}
          description={i18n.t(`zobel.vision.${kind}Hint`)}
        >
          {#if vision.download === kind}
            <span role="status">{vision.progress}%</span>
            <Button size="small" onclick={() => imageSearch()?.cancelDownload()}
              >{i18n.t('zobel.ai.cancelDownload')}</Button
            >
          {:else if vision[kind]}
            <span>{i18n.t('zobel.vision.installed')}</span>
          {:else}
            <Button
              size="small"
              disabled={!vision.ready || running || !!vision.download}
              onclick={() => void imageSearch()?.install(kind)}
              >{i18n.t('zobel.ai.download')}</Button
            >
          {/if}
        </SettingsRow>
      {/each}
      {#if vision.image}
        {#each controls as key (key)}
          <SettingsRow
            id={'zobel-vision-' + key}
            title={i18n.t(`zobel.vision.${key}`)}
            description={i18n.t(`zobel.vision.${key}Hint`)}
          >
            <Switch
              label={i18n.t(`zobel.vision.${key}`)}
              checked={vision[key]}
              onCheckedChange={(value) => imageSearch()?.update({ [key]: value })}
            />
          </SettingsRow>
        {/each}
      {/if}
      <SettingsRow
        id="zobel-vision-index"
        title={i18n.t('zobel.vision.index', { count: vision.count })}
        description={i18n.t(`zobel.vision.status.${vision.status}`, {
          total: vision.total,
          skipped: vision.skipped,
        })}
      >
        {#if vision.image}
          {#if running}
            <Button size="small" onclick={() => imageSearch()?.pause()}
              >{i18n.t('zobel.vision.pause')}</Button
            >
          {:else}
            <Button
              size="small"
              disabled={!!vision.download || !vision.ready}
              onclick={() => void imageSearch()?.run(true)}>{i18n.t('zobel.vision.start')}</Button
            >
          {/if}
        {/if}
      </SettingsRow>
      <SettingsRow id="zobel-vision-sensitivity" title={i18n.t('zobel.vision.sensitivity')}>
        <Select
          aria-label={i18n.t('zobel.vision.sensitivity')}
          value={vision.sensitivity}
          items={Object.keys(sensitivities).map((value) => ({
            value,
            label: i18n.t(`zobel.vision.${value as Options['sensitivity']}`),
          }))}
          onValueChange={(value) =>
            imageSearch()?.update({ sensitivity: value as Options['sensitivity'] })}
        />
      </SettingsRow>
      <SettingsRow
        id="zobel-vision-sync"
        title={i18n.t('zobel.vision.sync')}
        description={i18n.t('zobel.vision.syncHint')}
      >
        <Switch
          label={i18n.t('zobel.vision.sync')}
          checked={vision.sync}
          onCheckedChange={(sync) => {
            confirming = false;
            imageSearch()?.update({ sync });
          }}
        />
      </SettingsRow>
      {#if vision.sync}
        <SettingsRow
          id="zobel-vision-share-count"
          title={i18n.t('zobel.vision.shareCount')}
          description={i18n.t('zobel.vision.shareHint')}
        >
          <Select
            aria-label={i18n.t('zobel.vision.shareCount')}
            value={String(vision.shareCount)}
            disabled={!vision.ready}
            items={SHARE_COUNTS.map((count) => ({ value: String(count), label: String(count) }))}
            onValueChange={(value) => imageSearch()?.setShareCount(Number(value))}
          />
        </SettingsRow>
      {/if}
      {#if vision.sync && vision.syncStatus !== 'idle'}
        <li class="settings-form">
          <span role="status"
            >{i18n.t(`zobel.vision.syncStatus.${vision.syncStatus}`, {
              limit: vision.shareCount,
            })}</span
          >
        </li>
      {/if}
      {#if vision.count > 0}
        <SettingsRow
          id="zobel-vision-clear"
          title={i18n.t(vision.sync ? 'zobel.vision.clearSynced' : 'zobel.vision.clear')}
        >
          {#if confirming}
            <Button size="small" onclick={() => (confirming = false)}
              >{i18n.t('zobel.ai.keep')}</Button
            >
            <Button
              size="small"
              variant="danger"
              onclick={() => {
                confirming = false;
                imageSearch()?.clear();
              }}>{i18n.t(vision.sync ? 'zobel.ai.confirmClear' : 'zobel.ai.confirmDelete')}</Button
            >
          {:else}
            <Button size="small" onclick={() => (confirming = true)}
              >{i18n.t('zobel.ai.forget')}</Button
            >
          {/if}
        </SettingsRow>
      {/if}
      {#if vision.text || vision.image}
        <SettingsRow id="zobel-vision-remove" title={i18n.t('zobel.vision.remove')}>
          <Button
            size="small"
            disabled={running || !!vision.download}
            onclick={() => void imageSearch()?.remove()}>{i18n.t('zobel.ai.forget')}</Button
          >
        </SettingsRow>
      {/if}
    {/if}
  </ul>
</SettingsSection>
