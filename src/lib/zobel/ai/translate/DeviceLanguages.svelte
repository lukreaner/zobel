<!-- Settings → AI → translating on the device: the languages that are there, and more of them. -->
<script lang="ts">
  import { onMount } from 'svelte';

  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';

  import { languageName } from '../languages.js';
  import { DETECTED } from './device/detect-language.js';
  import {
    cancelDownload,
    deviceModels,
    downloadLanguages,
    forgetLanguage,
    installedList,
    missingFrom,
    refreshInstalled,
  } from './device/languages.svelte.js';
  import { routeFor } from './device/models.js';
  import { targetLanguage } from './translations.svelte.js';

  let chosen = $state('');
  let installed = $derived(installedList());
  let to = $derived(targetLanguage());
  let offered = $derived(
    DETECTED.filter(
      (code) =>
        code !== to &&
        !routeFor(code, to).every((key) => installed.some((entry) => entry.key === key))
    )
      .map((code) => ({ value: code, label: languageName(code) }))
      .sort((a, b) => a.label.localeCompare(b.label))
  );

  onMount(() => {
    void refreshInstalled();
  });

  function nameOf(key: string): string {
    // `zh-Hans-en`: the language's own code may have a hyphen.
    const [from, into] = key.startsWith('en-')
      ? ['en', key.slice(3)]
      : [key.slice(0, key.lastIndexOf('-')), key.slice(key.lastIndexOf('-') + 1)];
    return `${languageName(from)} → ${languageName(into)}`;
  }

  async function download(): Promise<void> {
    if (chosen === '') return;
    if (await downloadLanguages(await missingFrom(routeFor(chosen, to)))) chosen = '';
  }
</script>

<SettingsRow
  id="zobel-translate-add"
  title={i18n.t('zobel.translate.languages')}
  description={i18n.t('zobel.translate.languagesHint')}
  wide
>
  {#if deviceModels.downloading}
    <span role="status">
      {i18n.t('zobel.translate.downloading', { percent: deviceModels.percent })}
    </span>
    <Button size="small" onclick={cancelDownload}>{i18n.t('common.cancel')}</Button>
  {:else}
    <Select
      bind:value={chosen}
      items={offered}
      aria-label={i18n.t('zobel.translate.from')}
      placeholder={i18n.t('zobel.translate.from')}
    />
    <Button size="small" disabled={chosen === ''} onclick={() => void download()}>
      {i18n.t('zobel.translate.download')}
    </Button>
  {/if}
</SettingsRow>
{#if deviceModels.failed}
  <li class="settings-form" role="alert">{i18n.t('zobel.translate.failedHere')}</li>
{/if}
{#each installed as { key, size } (key)}
  <SettingsRow
    id={`zobel-translate-${key}`}
    title={nameOf(key)}
    description={i18n.t('zobel.translate.size', { size: Math.round(size / 1e6) })}
  >
    <Button size="small" onclick={() => void forgetLanguage(key)}>{i18n.t('common.delete')}</Button>
  </SettingsRow>
{/each}
