<!--
  Zobel's design editor, a page of its own (`src/routes/(app)/design/+page.svelte`), opened from
  Settings → Appearance → Themes. Easy to start: a palette to begin from and five base controls
  shape the whole palette (`design.ts`). Behind them, every variable of the design can be set on
  its own, in folded sections with a search across all of them, and whatever no variable reaches
  takes variables and CSS of one's own. A picture of the app stays in view above the controls,
  drawn in the design (`previewValues`); "Whole app" shows it on the whole app as well (Sable's
  theme preview), which once changed the whole page while it was being edited.
-->
<script lang="ts">
  import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
  import { onDestroy } from 'svelte';
  import ArrowCounterClockwiseIcon from 'phosphor-svelte/lib/ArrowCounterClockwiseIcon';
  import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon';
  import UploadSimpleIcon from 'phosphor-svelte/lib/UploadSimpleIcon';

  import { i18n } from '#lib/i18n.js';
  import { clearThemePreview, previewTheme } from '#lib/settings/custom-themes.svelte.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import Slider from '#lib/ui/primitives/Slider.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import Switcher from '#lib/ui/primitives/Switcher.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import {
    MAX_THEME_FILE_BYTES,
    themeFileBaseName,
    themeFileMetadata,
  } from '#lib/settings/theme-file.js';

  import {
    compileDesign,
    designFromCss,
    previewValues,
    newDesign,
    SABLE_BASE,
    safeValue,
    type Design,
    type DesignKind,
  } from './design.js';
  import { exportDesign, saveDesign } from './designs.svelte.js';
  import DesignPreview from './DesignPreview.svelte';
  import {
    CATALOG_TOKENS,
    DESIGN_SECTIONS,
    FONT_PRESETS,
    PALETTES,
    type DesignOption,
  } from './options.js';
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
  /** Sections drawn: a closed one costs nothing, with some 250 controls in all. */
  let opened = $state<string[]>([]);
  /** The slider a person last took hold of: a slider only writes once it is used. */
  let held = $state<string | null>(null);
  let newName = $state('');
  let newValue = $state('');

  const t = (key: string, values?: Record<string, unknown>): string =>
    i18n.t(`zobel.designer.${key}`, values);

  /** The picture of the design, whose variables the controls read. */
  let scope = $state<HTMLElement>();
  /** The whole app in the design while editing, as a theme preview; off, only the picture. */
  let wholeApp = $state(false);
  let scopeStyle = $derived(
    Object.entries(previewValues(draft))
      .map(([name, value]) => `--${name}: ${value}`)
      .join('; ')
  );

  $effect(() => {
    if (wholeApp) {
      const css = compileDesign(draft);
      previewTheme({ source: 'zobel-designer', name: draft.name, kind: draft.kind, css });
    } else {
      clearThemePreview();
    }
    void scopeStyle;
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

  /** A step's own name where there is one ("body", "small"), else the step as it is. */
  function stepName(step: string): string {
    const key = `stepName.${step}`;
    const name = t(key);
    return name === `zobel.designer.${key}` ? step : name;
  }

  function labelOf(option: DesignOption): string {
    if (option.state) return `${t(option.label)} · ${t(option.state)}`;
    if (option.values?.step !== undefined) {
      return t(option.label, { step: stepName(option.values.step) });
    }
    return t(option.label);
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
    return variable(token, scope);
  }

  function colorOf(token: string): string {
    void shown;
    return colorToHex(draft.values[token] ?? variable(token, scope)) ?? '#000000';
  }

  function pxOf(token: string): number {
    void shown;
    const own = /^(-?[\d.]+)px$/.exec(draft.values[token] ?? '');
    return own ? Number(own[1]) : Math.round(variablePx(token, scope) * 2) / 2;
  }

  function numberOf(token: string): number {
    void shown;
    return Number.parseFloat(draft.values[token] ?? variable(token, scope)) || 0;
  }

  /** A font size in rem, as the text size of the accessibility settings scales it. */
  function remOf(token: string): number {
    void shown;
    const own = /^calc\(([\d.]+)rem \* var\(--text-scale\)\)$/.exec(draft.values[token] ?? '');
    if (own) return Number(own[1]);
    const scale = Number.parseFloat(variable('text-scale')) || 1;
    return Math.round((variablePx(token, scope) / 16 / scale) * 16) / 16;
  }

  /** Where a slider without a range of its own starts and ends: 0 to three times the value. */
  // Only remembered, never shown: a plain Map.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- read while drawing, never watched
  const startedAt = new Map<string, number>();
  function rangeOf(
    option: DesignOption,
    value: number
  ): { min: number; max: number; step: number } {
    if (option.min !== undefined && option.max !== undefined) {
      return { min: option.min, max: option.max, step: option.step ?? 1 };
    }
    if (!startedAt.has(option.token)) startedAt.set(option.token, value);
    const max = Math.max(16, Math.ceil((startedAt.get(option.token) ?? value) * 3));
    const step = option.step ?? (max <= 24 ? 0.5 : max > 600 ? 10 : 1);
    return { min: option.min ?? 0, max, step };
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

  function usePalette(palette: (typeof PALETTES)[number]): void {
    draft.kind = palette.kind;
    draft.base = { accent: palette.accent, background: palette.background, text: palette.text };
  }

  let fileInput = $state<HTMLInputElement>();

  /** Goes on with a theme file: an exported design, or any theme, as far as variables reach. */
  async function importFile(file: File | undefined): Promise<void> {
    if (!file) return;
    if (file.size > MAX_THEME_FILE_BYTES) {
      toasts.error(t('importFailed'));
      return;
    }
    try {
      const css = await file.text();
      const meta = themeFileMetadata(css);
      const name = meta.name ?? themeFileBaseName(file.name).replace(/\.css$/i, '');
      draft = designFromCss(css, name || t('untitled'), meta.kind);
      toasts.info(t('imported', { name: draft.name }));
    } catch (error: unknown) {
      console.debug('[zobel designer] the file could not be read', error);
      toasts.error(t('importFailed'));
    }
  }

  function startOver(): void {
    draft = newDesign(draft.kind, draft.name);
  }

  function toggled(section: string, open: boolean): void {
    const others = opened.filter((item) => item !== section);
    opened = open ? [...others, section] : others;
  }

  function addOwnVariable(): void {
    const name = newName.trim().replace(/^-+/, '').toLowerCase();
    if (!/^[a-z0-9-]+$/.test(name) || newValue.trim() === '') return;
    set(name, newValue);
    newName = '';
    newValue = '';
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
  let ownVariables = $derived(
    Object.entries(draft.values).filter(([token]) => !CATALOG_TOKENS.has(token))
  );
  const total = DESIGN_SECTIONS.reduce((sum, section) => sum + section.options.length, 0);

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

<svelte:window
  onkeydown={(event) => {
    // Escape leaves without saving, like the button; not while a dialog, menu or list is open.
    // (The app's own shortcuts mark Escape as handled even here, so that is not asked.)
    if (event.key !== 'Escape') return;
    const popup = '[data-state="open"]:is([role="dialog"], [role="menu"], [role="listbox"])';
    if (document.querySelector(popup)) return;
    onclose(null);
  }}
/>

<section class="zobel-designer" aria-label={t('title')}>
  <div class="pinned">
    <header class="head">
      <Button size="small" variant="secondary" onclick={() => onclose(null)}>
        <ArrowLeftIcon class="mirror-rtl" aria-hidden="true" />
        {t('discard')}
      </Button>
      <h3>{id ? t('editTitle') : t('newTitle')}</h3>
      <Button size="small" variant="primary" loading={saving} onclick={() => void save()}>
        {t('save')}
      </Button>
    </header>
    <div class="preview">
      <div
        class={['preview-scope', draft.kind]}
        style={scopeStyle}
        style:color-scheme={draft.kind}
        bind:this={scope}
      >
        {#if previewShown}<DesignPreview />{/if}
      </div>
      <p class="note">
        <span class="whole-app">
          <Switch bind:checked={wholeApp} label={t('wholeApp')} />
          <span aria-hidden="true">{t('wholeApp')}</span>
        </span>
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
    <div class="palettes" role="group" aria-label={t('palettes')}>
      <span class="label">{t('palettes')}<span class="hint">{t('palettesHint')}</span></span>
      <div class="palette-list">
        {#each PALETTES as palette (palette.id)}
          <button
            type="button"
            class="palette"
            onclick={() => {
              usePalette(palette);
            }}
          >
            <span class="dots" aria-hidden="true">
              <span style:background={palette.background}></span>
              <span style:background={palette.accent}></span>
              <span style:background={palette.text}></span>
            </span>
            {t(`palette.${palette.id}`)}
          </button>
        {/each}
        <button
          type="button"
          class="palette"
          onclick={() => {
            fileInput?.click();
          }}
        >
          <UploadSimpleIcon aria-hidden="true" />
          {t('importFile')}
        </button>
        <input
          bind:this={fileInput}
          class="file"
          type="file"
          accept=".css,text/css"
          onchange={(event) => {
            void importFile(event.currentTarget.files?.[0]);
            event.currentTarget.value = '';
          }}
        />
      </div>
    </div>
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
      <label class="field">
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

  <p class="details-note">{t('detailsNote', { count: total })}</p>
  <label class="search">
    <MagnifyingGlassIcon aria-hidden="true" />
    <TextInput bind:value={query} placeholder={t('search')} aria-label={t('search')} />
  </label>

  {#each sections as section (section.id)}
    {@const changed = section.options.filter((option) => draft.values[option.token]).length}
    {@const open = needle !== '' || opened.includes(section.id)}
    <details
      class="section"
      {open}
      ontoggle={(event) => {
        if (needle === '') toggled(section.id, event.currentTarget.open);
      }}
    >
      <summary>
        <span class="section-name">{t(section.label)}</span>
        <span class="count">{t('options', { count: section.options.length })}</span>
        {#if changed > 0}<span class="changed">{t('changed', { count: changed })}</span>{/if}
        <span class="section-hint">{t(section.hint)}</span>
      </summary>
      {#if open}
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
                {:else if option.kind === 'text'}
                  <input
                    class="form-control raw"
                    value={own ?? ''}
                    placeholder={currentOf(option.token) || t('automatic')}
                    aria-label={labelOf(option)}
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
                    option.kind === 'length'
                      ? pxOf(option.token)
                      : option.kind === 'fontsize'
                        ? remOf(option.token)
                        : numberOf(option.token)}
                  {@const range = rangeOf(option, value)}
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
                      min={range.min}
                      max={range.max}
                      step={range.step}
                      {value}
                      oninput={(next) => {
                        // A slider snaps a value off its steps on its own; only a person's move counts.
                        if (held !== option.token) return;
                        set(
                          option.token,
                          option.kind === 'length'
                            ? `${String(next)}px`
                            : option.kind === 'fontsize'
                              ? `calc(${String(next)}rem * var(--text-scale))`
                              : String(next)
                        );
                      }}
                    />
                  </span>
                  <span class="reading"
                    >{value}{option.kind === 'length'
                      ? 'px'
                      : option.kind === 'fontsize'
                        ? 'rem'
                        : ''}</span
                  >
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
      {/if}
    </details>
  {/each}

  <details class="section" open={ownVariables.length > 0 || (draft.css ?? '') !== ''}>
    <summary>
      <span class="section-name">{t('section.own')}</span>
      <span class="section-hint">{t('section.ownHint')}</span>
    </summary>
    <div class="own-area">
      {#each ownVariables as [token, value] (token)}
        <div class="own-variable">
          <code>--{token}</code>
          <input
            class="form-control raw"
            {value}
            aria-label={t('rawValue', { name: `--${token}` })}
            onchange={(event) => {
              set(token, event.currentTarget.value);
            }}
          />
          <IconButton
            size="small"
            variant="ghost"
            label={t('reset', { name: `--${token}` })}
            onclick={() => {
              set(token, null);
            }}
          >
            <ArrowCounterClockwiseIcon />
          </IconButton>
        </div>
      {/each}
      <div class="own-variable">
        <input
          class="form-control raw"
          bind:value={newName}
          placeholder={t('ownName')}
          aria-label={t('ownName')}
        />
        <input
          class="form-control raw"
          bind:value={newValue}
          placeholder={t('ownValue')}
          aria-label={t('ownValue')}
        />
        <Button size="small" onclick={addOwnVariable}>{t('ownAdd')}</Button>
      </div>
      <label class="own-css">
        <span class="label">{t('ownCss')}<span class="hint">{t('ownCssHint')}</span></span>
        <textarea
          class="form-control raw"
          rows="6"
          spellcheck="false"
          value={draft.css ?? ''}
          onchange={(event) => {
            draft.css = event.currentTarget.value;
          }}></textarea>
      </label>
    </div>
  </details>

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

  .preview {
    display: grid;
    gap: var(--space-100);
  }

  .note,
  .hint,
  .section-hint,
  .details-note,
  .count {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-normal);
    margin: 0;
  }

  .whole-app {
    align-items: center;
    display: inline-flex;
    gap: var(--space-200);
    margin-inline-end: var(--space-300);
  }

  .note {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-100);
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

  .label {
    display: grid;
    font-weight: var(--font-weight-medium);
    min-width: 0;
  }

  .field :global(.slider) {
    flex: 1 1 10rem;
  }

  .palettes {
    display: grid;
    gap: var(--space-200);
  }

  .file {
    display: none;
  }

  /* Wrapped, not scrolled sideways: a row that scrolls sideways took the page along with it. */
  .palette-list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    padding-block-end: var(--space-100);
  }

  .palette {
    align-items: center;
    background: var(--bg-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-pill, 9999px);
    color: var(--bg-on-container);
    cursor: pointer;
    display: inline-flex;
    flex: none;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-200);
    padding: var(--space-100) var(--space-300) var(--space-100) var(--space-100);
  }

  .dots {
    display: inline-flex;
  }

  .dots > span {
    block-size: 1.25rem;
    border: 1px solid rgb(127 127 127 / 40%);
    border-radius: 50%;
    inline-size: 1.25rem;
    margin-inline-end: -0.375rem;
  }

  .dots > span:last-child {
    margin-inline-end: 0;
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
    align-items: baseline;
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

  .slider-hold {
    display: flex;
    flex: 1;
  }

  .slider-hold :global(.slider) {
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
    min-width: 4rem;
    text-align: end;
  }

  .own-area {
    display: grid;
    gap: var(--space-300);
    padding: 0 var(--space-400) var(--space-400);
  }

  .own-variable {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  .own-variable code {
    font-size: var(--font-size-small);
  }

  .own-css {
    display: grid;
    gap: var(--space-200);
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }
</style>
