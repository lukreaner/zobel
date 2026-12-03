<!--
  Settings → Appearance → Themes: Zobel's design editor and the designs made with it. Each is
  one of Sable's custom themes, so it also shows in Sable's list of themes above, and is chosen
  for light or dark there like any other. Editing happens right here, in place of the list.
-->
<script lang="ts">
  import PaletteIcon from 'phosphor-svelte/lib/PaletteIcon';

  import { i18n } from '#lib/i18n.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { resolveTheme } from '#lib/settings/theme.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import '#lib/ui/primitives/settings-row.css';

  import { newDesign, type Design } from './design.js';
  import { deleteDesign, exportDesign, storedDesigns } from './designs.svelte.js';
  import DesignEditor from './DesignEditor.svelte';

  const t = (key: string, values?: Record<string, unknown>): string =>
    i18n.t(`zobel.designer.${key}`, values);

  let editing = $state<{ id: string | null; design: Design } | null>(null);
  let designs = $derived(storedDesigns());

  function startNew(): void {
    const dark =
      typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
    const kind = resolveTheme(preferences.theme, dark);
    editing = { id: null, design: newDesign(kind, t('untitled')) };
  }

  async function exportOne(design: Design): Promise<void> {
    if ((await exportDesign(design)) === 'failed') toasts.error(t('exportFailed'));
  }
</script>

{#if editing}
  <DesignEditor
    id={editing.id}
    design={editing.design}
    onclose={() => {
      editing = null;
    }}
  />
{:else}
  <ul class="settings settings-rows">
    <SettingsRow
      id="zobel-design-editor"
      data-settings-focus="zobel-design-editor"
      title={t('title')}
      description={t('hint')}
      wide
    >
      <Button size="small" onclick={startNew}>
        <PaletteIcon aria-hidden="true" />
        {t('new')}
      </Button>
    </SettingsRow>
    {#each designs as entry (entry.id)}
      <li class="design">
        <span class="swatches" aria-hidden="true">
          <span style:background={entry.design.base.background}></span>
          <span style:background={entry.design.base.accent}></span>
          <span style:background={entry.design.base.text}></span>
        </span>
        <span class="name">
          {entry.design.name}
          <span class="meta">{t(entry.design.kind)}{entry.active ? ` · ${t('inUse')}` : ''}</span>
        </span>
        <span class="actions">
          <Button
            size="small"
            variant="ghost"
            onclick={() => {
              editing = { id: entry.id, design: entry.design };
            }}>{t('edit')}</Button
          >
          <Button size="small" variant="ghost" onclick={() => void exportOne(entry.design)}
            >{t('export')}</Button
          >
          <Button
            size="small"
            variant="ghost"
            onclick={() => {
              deleteDesign(entry.id);
            }}>{t('delete')}</Button
          >
        </span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .design {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200) var(--space-300);
    padding: var(--space-200) var(--space-400);
  }

  .swatches {
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius);
    display: flex;
    flex: none;
    overflow: hidden;
  }

  .swatches > span {
    block-size: 1.75rem;
    inline-size: 0.875rem;
  }

  .name {
    display: grid;
    flex: 1 1 8rem;
    font-weight: var(--font-weight-medium);
    min-width: 0;
  }

  .meta {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-normal);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-100);
  }
</style>
