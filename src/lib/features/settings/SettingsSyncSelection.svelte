<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
  import { i18n } from '#lib/i18n.js';
  import {
    isLockedPreference,
    preferences,
    setPreferenceSync,
    syncsPreference,
  } from '#lib/settings/preferences.svelte.js';
  import { syncGroups } from '#lib/settings/sync-groups.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import '#lib/ui/primitives/settings-row.css';

  let editing = $state(false);
  let expanded = $state('');
  let query = $state('');
  const search = $derived(query.trim().toLocaleLowerCase());
  const groups = $derived.by(() => {
    if (!editing) return [];
    return syncGroups.flatMap((group) => {
      const title = i18n.t(group.name);
      const choices = group.choices.filter((item) => !isLockedPreference(item.key));
      const keys = choices.map((item) => item.key);
      const visible =
        search && !title.toLocaleLowerCase().includes(search)
          ? choices.filter((item) => i18n.t(item.name).toLocaleLowerCase().includes(search))
          : choices;
      return visible.length
        ? [{ ...group, title, visible, keys, count: keys.filter(syncsPreference).length }]
        : [];
    });
  });
</script>

<ul class="settings-rows">
  <SettingsRow
    id="sync-selection"
    title={i18n.t('zobel.sync.title')}
    description={i18n.t('zobel.sync.hint')}
  >
    <Button
      size="small"
      aria-expanded={editing}
      onclick={() => {
        editing = !editing;
        query = '';
      }}
    >
      {i18n.t(editing ? 'common.close' : 'zobel.sync.choose')}
    </Button>
  </SettingsRow>
</ul>

{#if editing}
  <div class="settings-form selection">
    {#if !preferences.settingsSync}
      <p class="settings-note"><strong>{i18n.t('zobel.sync.paused')}</strong></p>
    {/if}
    <p class="settings-note">{i18n.t('zobel.sync.explain')}</p>
    <TextInput
      type="search"
      bind:value={query}
      placeholder={i18n.t('zobel.sync.search')}
      aria-label={i18n.t('zobel.sync.search')}
    />
    {#each groups as group (group.id)}
      {@const open = Boolean(search) || expanded === group.id}
      {@const Icon = group.icon}
      <section>
        <button
          type="button"
          class="category"
          aria-expanded={open}
          disabled={Boolean(search)}
          onclick={() => (expanded = open ? '' : group.id)}
        >
          <Icon />
          <span>{group.title}</span>
          <small
            >{i18n.t('zobel.sync.count', {
              selected: group.count,
              total: group.keys.length,
            })}</small
          >
          {#if !search}<CaretDownIcon />{/if}
        </button>
        {#if open}
          {#if !search}
            <div class="actions">
              <Button
                size="small"
                disabled={group.count === group.keys.length}
                onclick={() => setPreferenceSync(group.keys, true)}
              >
                {i18n.t('zobel.sync.all')}
              </Button>
              <Button
                size="small"
                disabled={group.count === 0}
                onclick={() => setPreferenceSync(group.keys, false)}
              >
                {i18n.t('zobel.sync.none')}
              </Button>
            </div>
          {/if}
          <ul class="settings-rows">
            {#each group.visible as choice (choice.key)}
              {@const title = i18n.t(choice.name)}
              {@const id = 'sync-choice-' + choice.key}
              <SettingsRow {title} control={id}>
                <Switch
                  {id}
                  label={title}
                  checked={syncsPreference(choice.key)}
                  onCheckedChange={(enabled) => setPreferenceSync([choice.key], enabled)}
                />
              </SettingsRow>
            {/each}
          </ul>
        {/if}
      </section>
    {:else}
      <p class="settings-note">{i18n.t('zobel.sync.empty')}</p>
    {/each}
    <p class="settings-note">{i18n.t('zobel.sync.separate')}</p>
  </div>
{/if}

<style>
  .selection {
    gap: var(--space-150);
    padding-block-start: 0;
  }

  section {
    border: var(--border-width) solid var(--bg-container-line);
    border-radius: var(--radius-inner);
    min-width: 0;
  }

  .category,
  .actions {
    align-items: center;
    display: flex;
    gap: var(--space-150);
    padding: var(--space-200) var(--space-300);
  }

  .category {
    background: transparent;
    border: 0;
    border-radius: inherit;
    color: inherit;
    cursor: pointer;
    font: inherit;
    min-height: var(--target-hit);
    text-align: start;
    width: 100%;
  }

  .category:disabled {
    cursor: default;
    opacity: 1;
  }

  .category:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
  }

  .category span {
    flex: 1;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .category small {
    color: var(--surface-var-on-container);
    font-variant-numeric: tabular-nums;
  }

  .category :global(svg) {
    flex: none;
    height: var(--icon-size-small);
    width: var(--icon-size-small);
  }

  .category[aria-expanded='true']:enabled :global(svg:last-child) {
    transform: rotate(180deg);
  }

  .actions {
    flex-wrap: wrap;
    padding-block-start: 0;
  }
</style>
