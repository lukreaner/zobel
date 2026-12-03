<!--
  Zobel's design editor (Settings → Appearance → Themes → Design editor). A few base controls
  shape the whole palette (`design.ts`); every detail behind them is in folded sections, with a
  search across all of them. While it is open the whole app shows the design (Sable's theme
  preview), and a small picture of the app stays in view above the controls.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import ArrowCounterClockwiseIcon from 'phosphor-svelte/lib/ArrowCounterClockwiseIcon';
  import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon';

  import { i18n } from '#lib/i18n.js';
  import { holdOverlayBack } from '#lib/platform/overlay-back.svelte.js';
  import { clearThemePreview, previewTheme } from '#lib/settings/custom-themes.svelte.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import Slider from '#lib/ui/primitives/Slider.svelte';
  import Switcher from '#lib/ui/primitives/Switcher.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';

  import {
    compileDesign,
    newDesign,
    SABLE_BASE,
    safeValue,
    type Design,
    type DesignKind,
  } from './design.js';
  import { exportDesign, saveDesign } from './designs.svelte.js';
  import DesignPreview from './DesignPreview.svelte';
  import { DESIGN_SECTIONS, FONT_PRESETS, type DesignOption } from './options.js';
  import { colorToHex, variable, variablePx } from './resolve.js';

  interface Props {
    /** The theme the design was opened from, or null for a new one. */
    id: string | null;
    design: Design;
    onclose: (savedId: string | null) => void;
  }

  let { id, design, onclose }: Props = $props();

  // A copy to edit: the stored design only changes on "Save".
  // svelte-ignore state_referenced_locally
  let draft = $state<Design>(JSON.parse(JSON.stringify(design)) as Design);
  let query = $state('');
  /** Counts up once the page shows the draft, so the controls read its values anew. */
  let shown = $state(0);
  let saving = $state(false);
  let previewShown = $state(true);
  let root = $state<HTMLElement>();

  // Opened from further down the settings: the editor starts at the top of the view.
  $effect(() => {
    root?.scrollIntoView({ block: 'start' });
  });

  const t = (key: string, values?: Record<string, unknown>): string =>
    i18n.t(`zobel.designer.${key}`, values);

  $effect(() => {
    const css = compileDesign(draft);
    previewTheme({ source: 'zobel-designer', name: draft.name, kind: draft.kind, css });
    const frame = requestAnimationFrame(() => {
      shown += 1;
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  onDestroy(() => {
    clearThemePreview();
  });

  holdOverlayBack(
    () => true,
    () => {
      onclose(null);
    }
  );

  function labelOf(option: DesignOption): string {
    return option.state ? `${t(option.label)} · ${t(option.state)}` : t(option.label);
  }

  function set(token: string, value: string | null): void {
    const keep = value !== null && value.trim() !== '' && safeValue(value);
    draft.values = Object.fromEntries([
      ...Object.entries(draft.values).filter(([name]) => name !== token),
      ...(keep ? [[token, value.trim()]] : []),
    ]);
  }

  /** The value on the page now, for a placeholder. */
  function currentOf(token: string): string {
    void shown;
    return variable(token);
  }

  /** The slider a person last took hold of: a slider only writes once it is used. */
  let held = $state<string | null>(null);

  function colorOf(token: string): string {
    void shown;
    return colorToHex(draft.values[token] ?? variable(token)) ?? '#000000';
  }

  function pxOf(token: string): number {
    void shown;
    const own = /^(-?[\d.]+)px$/.exec(draft.values[token] ?? '');
    return own ? Number(own[1]) : Math.round(variablePx(token) * 2) / 2;
  }

  function numberOf(token: string): number {
    void shown;
    return Number.parseFloat(draft.values[token] ?? variable(token)) || 0;
  }

  function chooseKind(next: string): void {
    const kind: DesignKind = next === 'dark' ? 'dark' : 'light';
    if (kind === draft.kind) return;
    const before = SABLE_BASE[draft.kind];
    // Sable's own colours follow to the other kind; colours of one's own stay.
    const base = { ...draft.base };
    for (const key of ['accent', 'background', 'text'] as const) {
      if (base[key].toLowerCase() === before[key]) base[key] = SABLE_BASE[kind][key];
    }
    draft.kind = kind;
    draft.base = base;
  }

  function startOver(): void {
    draft = newDesign(draft.kind, draft.name);
  }

  let needle = $derived(query.trim().toLowerCase());
  let sections = $derived(
    DESIGN_SECTIONS.map((section) => ({
      ...section,
      options: section.options.filter(
        (option) =>
          needle === '' ||
          labelOf(option).toLowerCase().includes(needle) ||
          option.token.includes(needle) ||
          t(section.label).toLowerCase().includes(needle)
      ),
    })).filter((section) => section.options.length > 0)
  );

  async function save(): Promise<void> {
    saving = true;
    try {
      const saved = saveDesign(id, {
        ...$state.snapshot(draft),
        name: draft.name.trim() || t('untitled'),
      });
      toasts.info(t('saved'));
      onclose(saved);
    } finally {
      saving = false;
    }
  }

  async function exportDraft(): Promise<void> {
    const outcome = await exportDesign($state.snapshot(draft));
    if (outcome === 'failed') toasts.error(t('exportFailed'));
  }
</script>

<section class="zobel-designer" aria-label={t('title')} bind:this={root}>
  <div class="pinned">
    <header class="head">
      <Button size="small" variant="ghost" onclick={() => onclose(null)}>{t('cancel')}</Button>
      <h3>{id ? t('editTitle') : t('newTitle')}</h3>
      <Button size="small" variant="primary" loading={saving} onclick={() => void save()}>
        {t('save')}
      </Button>
    </header>

    <div class="preview">
      {#if previewShown}<DesignPreview />{/if}
      <p class="note">
        {t('previewNote')}
        <button
          type="button"
          class="toggle"
          aria-expanded={previewShown}
          onclick={() => {
            previewShown = !previewShown;
          }}>{t(previewShown ? 'hidePreview' : 'showPreview')}</button
        >
      </p>
    </div>
  </div>

  <div class="basics">
    <label class="field">
      <span class="label">{t('name')}</span>
      <TextInput bind:value={draft.name} placeholder={t('untitled')} maxlength={60} />
    </label>
    <div class="field">
      <span class="label">{t('kind')}</span>
      <Switcher
        label={t('kind')}
        value={draft.kind}
        items={[
          { value: 'light', label: t('light') },
          { value: 'dark', label: t('dark') },
        ]}
        onValueChange={chooseKind}
      />
    </div>
    {#each [['accent', 'accentHint'], ['background', 'backgroundHint'], ['text', 'textHint']] as const as [key, hint] (key)}
      <label class="field color-field">
        <span class="label">{t(key)}<span class="hint">{t(hint)}</span></span>
        <input
          type="color"
          value={colorToHex(draft.base[key]) ?? '#000000'}
          aria-label={t(key)}
          oninput={(event) => {
            draft.base = { ...draft.base, [key]: event.currentTarget.value };
          }}
        />
      </label>
    {/each}
    <div class="field">
      <span class="label"
        >{t('roundness')}<span class="hint">{Math.round(draft.roundness * 100)} %</span></span
      >
      <Slider
        label={t('roundness')}
        min={0}
        max={2.5}
        step={0.05}
        value={draft.roundness}
        oninput={(value) => {
          draft.roundness = value;
        }}
      />
    </div>
  </div>

  <label class="search">
    <MagnifyingGlassIcon aria-hidden="true" />
    <TextInput bind:value={query} placeholder={t('search')} aria-label={t('search')} />
  </label>

  {#each sections as section (section.id)}
    {@const changed = section.options.filter((option) => draft.values[option.token]).length}
    <details class="section" open={needle !== ''}>
      <summary>
        <span class="section-name">{t(section.label)}</span>
        {#if changed > 0}<span class="changed">{t('changed', { count: changed })}</span>{/if}
        <span class="section-hint">{t(section.hint)}</span>
      </summary>
      <ul class="options">
        {#each section.options as option (option.token)}
          {@const own = draft.values[option.token]}
          <li class={['option', { own: own !== undefined }]}>
            <span class="option-name">{labelOf(option)}</span>
            <span class="control">
              {#if option.kind === 'color'}
                <input
                  type="color"
                  value={colorOf(option.token)}
                  aria-label={labelOf(option)}
                  oninput={(event) => {
                    set(option.token, event.currentTarget.value);
                  }}
                />
                <input
                  class="form-control raw"
                  value={own ?? ''}
                  placeholder={currentOf(option.token) || t('automatic')}
                  aria-label={t('rawValue', { name: labelOf(option) })}
                  onchange={(event) => {
                    set(option.token, event.currentTarget.value);
                  }}
                />
              {:else if option.kind === 'font'}
                <select
                  class="form-control"
                  aria-label={labelOf(option)}
                  value={FONT_PRESETS.find((preset) => preset.value === (own ?? ''))?.value ??
                    'custom'}
                  onchange={(event) => {
                    const value = event.currentTarget.value;
                    if (value !== 'custom') set(option.token, value === '' ? null : value);
                  }}
                >
                  {#each FONT_PRESETS as preset (preset.value)}
                    <option value={preset.value}>{t(preset.label)}</option>
                  {/each}
                  <option value="custom">{t('font.custom')}</option>
                </select>
                <input
                  class="form-control raw"
                  value={own ?? ''}
                  placeholder={t('font.placeholder')}
                  aria-label={t('rawValue', { name: labelOf(option) })}
                  onchange={(event) => {
                    set(option.token, event.currentTarget.value);
                  }}
                />
              {:else}
                {@const value =
                  option.kind === 'length' ? pxOf(option.token) : numberOf(option.token)}
                <span
                  class="slider-hold"
                  role="presentation"
                  onpointerdown={() => {
                    held = option.token;
                  }}
                  onkeydown={() => {
                    held = option.token;
                  }}
                >
                  <Slider
                    label={labelOf(option)}
                    min={option.min ?? 0}
                    max={option.max ?? 100}
                    step={option.step ?? 1}
                    {value}
                    oninput={(next) => {
                      // A slider snaps a value off its steps on its own; only a person's move counts.
                      if (held !== option.token) return;
                      set(
                        option.token,
                        option.kind === 'length' ? `${String(next)}px` : String(next)
                      );
                    }}
                  />
                </span>
                <span class="reading">{value}{option.unit}</span>
              {/if}
              {#if own !== undefined}
                <IconButton
                  size="small"
                  variant="ghost"
                  label={t('reset', { name: labelOf(option) })}
                  onclick={() => {
                    set(option.token, null);
                  }}
                >
                  <ArrowCounterClockwiseIcon />
                </IconButton>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    </details>
  {/each}

  <footer class="foot">
    <Button size="small" onclick={() => void exportDraft()}>{t('export')}</Button>
    <Button size="small" variant="ghost" onclick={startOver}>{t('startOver')}</Button>
  </footer>
</section>

<style>
  .zobel-designer {
    display: grid;
    gap: var(--space-400);
  }

  /* The header and the picture stay in view together while the controls scroll under them. */
  .pinned {
    background: var(--bg-container);
    display: grid;
    gap: var(--space-200);
    padding-block-end: var(--space-200);
    position: sticky;
    top: 0;
    z-index: 3;
  }

  .head {
    align-items: center;
    display: flex;
    gap: var(--space-300);
    justify-content: space-between;
    padding-block-start: var(--space-200);
  }

  h3 {
    font-size: var(--font-size-heading);
    margin: 0;
  }

  /* The picture stays in view while the controls below it scroll. */
  .preview {
    display: grid;
    gap: var(--space-100);
  }

  .slider-hold {
    display: flex;
    flex: 1;
  }

  .slider-hold :global(.slider) {
    flex: 1;
  }

  .note,
  .hint,
  .section-hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .toggle {
    background: none;
    border: 0;
    color: var(--primary-main);
    cursor: pointer;
    font: inherit;
    padding: 0;
    text-decoration: underline;
  }

  .basics {
    background: var(--surface-container);
    border-radius: var(--radius-outer);
    display: grid;
    gap: var(--space-300);
    padding: var(--space-400);
  }

  .field {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200) var(--space-400);
    justify-content: space-between;
  }

  .field > .label {
    display: grid;
    font-weight: var(--font-weight-medium);
    min-width: 0;
  }

  .field :global(.slider) {
    flex: 1 1 10rem;
  }

  input[type='color'] {
    background: none;
    block-size: 2.25rem;
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius);
    cursor: pointer;
    flex: none;
    inline-size: 3rem;
    padding: 2px;
  }

  .search {
    align-items: center;
    display: flex;
    gap: var(--space-200);
  }

  .section {
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-outer);
  }

  summary {
    cursor: pointer;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-100) var(--space-300);
    padding: var(--space-300) var(--space-400);
  }

  .section-name {
    font-weight: var(--font-weight-medium);
  }

  .changed {
    color: var(--primary-main);
    font-size: var(--font-size-small);
  }

  .section-hint {
    flex-basis: 100%;
  }

  .options {
    display: grid;
    list-style: none;
    margin: 0;
    padding: 0 var(--space-400) var(--space-300);
  }

  .option {
    align-items: center;
    border-block-start: var(--border-width) solid var(--surface-container-line);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200) var(--space-300);
    justify-content: space-between;
    padding-block: var(--space-200);
  }

  .option.own .option-name {
    color: var(--primary-main);
    font-weight: var(--font-weight-medium);
  }

  .control {
    align-items: center;
    display: flex;
    flex: 1 1 14rem;
    gap: var(--space-200);
    justify-content: flex-end;
  }

  .control :global(.slider) {
    flex: 1;
  }

  .raw {
    flex: 1;
    font-family: var(--font-family-mono);
    font-size: var(--font-size-small);
    min-width: 0;
  }

  .reading {
    font-variant-numeric: tabular-nums;
    min-width: 3.5rem;
    text-align: end;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }
</style>
