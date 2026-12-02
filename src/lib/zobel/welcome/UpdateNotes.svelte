<!--
  What an update brought, once after the first start of a new version (`update-notes.svelte.ts`):
  each new thing with its text from "New in Zobel" and its settings right below, switches and
  choices as on the settings page, so the new things can be tried out before going on.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import GiftIcon from 'phosphor-svelte/lib/GiftIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { isAndroid } from '#lib/platform/os.js';
  import { afterOverlayPops } from '#lib/platform/overlay-back.svelte.js';
  import type { Preferences } from '#lib/settings/definitions.js';
  import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
  import { settingFocusId, settingsContext } from '#lib/settings/registry.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import { changeCount, groupLabel, inlineParts } from '../changelog.js';
  import { featureLinkPath, resolveFeatureLink, type ZobelFeature } from '../features.js';
  import {
    finishUpdateNotes,
    settingDefinition,
    updateNotes,
    updateNotesIfDue,
  } from './update-notes.svelte.js';

  const context = settingsContext(useCoreClient());

  $effect(() => {
    void updateNotesIfDue();
  });

  /** The new things this device can use, each with the settings it links to. */
  let shown = $derived(
    updateNotes.features
      .filter((feature) => !feature.android || isAndroid())
      .map((feature) => ({
        feature,
        settings: feature.links.flatMap((link) => {
          if (!('setting' in link)) return [];
          if (!resolveFeatureLink(link, context)) return [];
          const definition = settingDefinition(link.setting);
          return definition && (definition.type === 'boolean' || definition.type === 'select')
            ? [definition]
            : [];
        }),
        others: feature.links.flatMap((link) => {
          const resolved = resolveFeatureLink(link, context);
          if (!resolved) return [];
          if ('setting' in link) {
            const definition = settingDefinition(link.setting);
            if (definition && (definition.type === 'boolean' || definition.type === 'select')) {
              return [];
            }
          }
          return [resolved];
        }),
      }))
  );

  function openLink(path: `settings/${string}`): void {
    finishUpdateNotes();
    // Closing gives back the history entry the sheet held; go on once it is gone.
    void afterOverlayPops().then(() => goto(resolve(path)));
  }

  function showEverything(): void {
    openLink('settings/zobel');
  }

  /** What Sable brought with these releases, counted rather than listed: it is often long. */
  let sableCount = $derived(
    updateNotes.releases.reduce(
      (count, release) =>
        count + release.fromSable.reduce((sum, block) => sum + changeCount(block.groups), 0),
      0
    )
  );

  function title(feature: ZobelFeature): string {
    return i18n.t(`zobel.features.${feature.id}`);
  }
</script>

{#snippet content(desktop: boolean)}
  <div class={['zobel-update', { sheet: !desktop }]}>
    <header>
      <span class="icon" aria-hidden="true"><GiftIcon /></span>
      <p class="kicker">{i18n.t('zobel.updateNotes.kicker', { version: updateNotes.version })}</p>
      <h2>{i18n.t('zobel.updateNotes.title')}</h2>
      <p class="hint">
        {i18n.t(shown.length > 0 ? 'zobel.updateNotes.hint' : 'zobel.updateNotes.hintChanges')}
      </p>
    </header>
    {#if shown.length > 0}
      <ul class="features">
        {#each shown as { feature, settings, others } (feature.id)}
          <li class="feature">
            <div class="feature-head">
              <span class="feature-icon" aria-hidden="true"><feature.icon /></span>
              <div class="feature-copy">
                <h3>{title(feature)}</h3>
                <p class="hint">{i18n.t(`zobel.features.${feature.id}Hint`)}</p>
              </div>
            </div>
            {#if settings.length > 0}
              <ul class="settings-rows">
                {#each settings as setting (setting.key)}
                  {@const control = `zobel-update-${settingFocusId(setting.key)}`}
                  <SettingsRow
                    title={i18n.t(setting.name)}
                    wide={setting.type !== 'boolean'}
                    control={setting.type === 'boolean' ? control : undefined}
                  >
                    {#if setting.type === 'boolean'}
                      {@const key = setting.key}
                      <Switch
                        id={control}
                        label={i18n.t(setting.name)}
                        checked={preferences[key]}
                        onCheckedChange={(checked) => {
                          setPreference(key, checked);
                          setting.onChange?.(checked);
                        }}
                      />
                    {:else if setting.type === 'select'}
                      {@const key = setting.key}
                      <Select
                        aria-label={i18n.t(setting.name)}
                        value={setting.getValue?.() ?? preferences[key]}
                        items={setting.options.map((option) => ({
                          value: option.value,
                          label: option.literal ? option.label : i18n.t(option.label),
                        }))}
                        onValueChange={(value) => {
                          if (setting.setValue) setting.setValue(value);
                          else setPreference(key, value as Preferences[typeof key]);
                          setting.onChange?.(value);
                        }}
                      />
                    {/if}
                  </SettingsRow>
                {/each}
              </ul>
            {/if}
            {#if others.length > 0}
              <div class="links">
                {#each others as link (featureLinkPath(link))}
                  <Button size="small" onclick={() => openLink(featureLinkPath(link))}>
                    {i18n.t(link.name)}
                  </Button>
                {/each}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if updateNotes.releases.length > 0}
      <section class="changes" aria-labelledby="zobel-update-changes">
        <h3 id="zobel-update-changes">{i18n.t('zobel.updateNotes.changes')}</h3>
        {#each updateNotes.releases as release (release.version)}
          {#if updateNotes.releases.length > 1}
            <h4>Zobel {release.version}</h4>
          {/if}
          {#each release.zobel as group, position (position)}
            {@const label = groupLabel(group.title)}
            {#if group.title !== '' && group.items.length > 0}
              <h5>{label === null ? group.title : i18n.t(label)}</h5>
            {/if}
            <ul>
              {#each group.items as item, index (index)}
                <li>
                  {#each inlineParts(item) as part, at (at)}{#if part.code}<code>{part.text}</code
                      >{:else}{part.text}{/if}{/each}
                </li>
              {/each}
            </ul>
          {/each}
        {/each}
        {#if sableCount > 0}
          <p class="hint">{i18n.t('zobel.updateNotes.fromSable', { count: sableCount })}</p>
        {/if}
        <div class="links">
          <Button size="small" onclick={() => openLink('settings/about')}>
            {i18n.t('zobel.updateNotes.changelog')}
          </Button>
        </div>
      </section>
    {/if}
    <footer class="actions">
      <Button variant="ghost" onclick={showEverything}
        >{i18n.t('zobel.updateNotes.everything')}</Button
      >
      <Button variant="primary" onclick={finishUpdateNotes}
        >{i18n.t('zobel.updateNotes.done')}</Button
      >
    </footer>
  </div>
{/snippet}

<ResponsiveDialog
  bind:open={
    () => updateNotes.open,
    (open) => {
      if (open) updateNotes.open = true;
      else finishUpdateNotes();
    }
  }
  label={i18n.t('zobel.updateNotes.title')}
  closeLabel={i18n.t('common.close')}
  children={content}
  expandable
/>

<style>
  .zobel-update {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--space-400);
    max-height: min(44rem, calc(100dvh - 4rem));
    min-height: 0;
    overflow: hidden auto;
    padding: var(--space-500);
    width: min(32rem, calc(100vw - 2rem));
  }

  .zobel-update.sheet {
    max-height: none;
    padding: var(--space-200) var(--space-400) var(--space-400);
    width: 100%;
  }

  header {
    display: grid;
    gap: var(--space-100);
  }

  .icon {
    align-items: center;
    background: var(--primary-container);
    border-radius: var(--radii-pill);
    color: var(--primary-on-container);
    display: inline-flex;
    font-size: var(--icon-size-medium);
    height: 2.75rem;
    justify-content: center;
    margin-bottom: var(--space-100);
    width: 2.75rem;
  }

  .kicker {
    color: var(--primary-main);
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-medium);
    margin: 0;
  }

  h2 {
    font-size: var(--font-size-heading);
    line-height: var(--line-height-heading);
    margin: 0;
  }

  h3 {
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-600);
    margin: 0;
  }

  .hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .features {
    display: grid;
    gap: var(--space-400);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .feature {
    display: grid;
    gap: var(--space-200);
  }

  .feature-head {
    align-items: start;
    display: flex;
    gap: var(--space-300);
  }

  .feature-icon {
    color: var(--primary-main);
    flex: none;
    font-size: var(--icon-size-medium);
    padding-top: 0.125rem;
  }

  .feature-copy {
    display: grid;
    gap: var(--space-050);
    min-width: 0;
  }

  .feature :global(.settings-rows) {
    background: var(--surface-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-inner);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .changes {
    display: grid;
    gap: var(--space-200);
  }

  .changes h4,
  .changes h5 {
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-600);
    margin: var(--space-100) 0 0;
  }

  .changes ul {
    display: grid;
    gap: var(--space-100);
    margin: 0;
    padding-inline-start: var(--space-500);
  }

  .changes li {
    font-size: var(--font-size-small);
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  .actions {
    display: flex;
    gap: var(--space-200);
    justify-content: flex-end;
  }
</style>
