<!--
  Settings → "New in Zobel": what Zobel adds to Sable, grouped, each with links to the settings
  that change it. The list is `features.ts`.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon';
  import ConfettiIcon from 'phosphor-svelte/lib/ConfettiIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { settingsContext } from '#lib/settings/registry.js';
  import AppPageShell from '#lib/ui/primitives/AppPageShell.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import StatusBadge from '#lib/ui/primitives/StatusBadge.svelte';
  import { isPlainClick } from '#lib/ui/plain-click.js';
  import '#lib/ui/primitives/settings-row.css';

  import {
    FEATURE_GROUPS,
    featureLinkPath,
    newestFeatureRelease,
    resolveFeatureLink,
    ZOBEL_FEATURES,
    type ResolvedLink,
  } from './features.js';
  import { showWelcome } from './welcome/welcome.svelte.js';

  const core = useCoreClient();
  const context = settingsContext(core);

  /** What came with the newest release is marked as new and comes first in its group. */
  const newest = newestFeatureRelease();
  const groups = FEATURE_GROUPS.map((group) => ({
    id: group,
    features: ZOBEL_FEATURES.filter((feature) => feature.group === group)
      .map((feature) => ({
        ...feature,
        fresh: feature.since === newest,
        resolved: feature.links.flatMap((link) => resolveFeatureLink(link, context) ?? []),
      }))
      .sort((left, right) => Number(right.fresh) - Number(left.fresh)),
  }));

  /**
   * Follows a link the way the settings' own list does: over the page behind when settings are
   * open on top of it (wide screens), as a page of its own on a phone, where "back" returns here.
   */
  function open(event: MouseEvent, link: ResolvedLink): void {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    const href = resolve(featureLinkPath(link));
    if (page.state.settings) {
      void goto(href, {
        shallow: true,
        replace: true,
        state: {
          overlay: page.state.overlay,
          settings: { section: link.section, focus: link.focus },
        },
      });
      return;
    }
    void goto(href);
  }
</script>

<AppPageShell maxWidth="56rem" title={i18n.t('zobel.features.title')} density="compact">
  <section class="intro" aria-labelledby="zobel-features-intro">
    <span class="intro-icon" aria-hidden="true"><ConfettiIcon /></span>
    <div class="intro-copy">
      <h2 id="zobel-features-intro">{i18n.t('zobel.features.introTitle')}</h2>
      <p>{i18n.t('zobel.features.intro')}</p>
    </div>
    <Button size="small" onclick={showWelcome}>{i18n.t('zobel.features.showWelcome')}</Button>
  </section>

  {#each groups as group (group.id)}
    <SettingsSection
      title={i18n.t(`zobel.features.groups.${group.id}`)}
      headingId="zobel-features-{group.id}"
    >
      <ul class="features">
        {#each group.features as feature (feature.id)}
          {@const Icon = feature.icon}
          <li class={['feature', { fresh: feature.fresh }]} id="zobel-feature-{feature.id}">
            <span class="feature-icon" aria-hidden="true"><Icon /></span>
            <div class="feature-copy">
              <div class="feature-name">
                <h3>{i18n.t(`zobel.features.${feature.id}`)}</h3>
                {#if feature.fresh}
                  <StatusBadge
                    class="feature-new"
                    variant="primary"
                    label={i18n.t('zobel.features.new')}
                  />
                {/if}
                {#if feature.android}
                  <StatusBadge label={i18n.t('zobel.features.android')} />
                {/if}
              </div>
              <p>{i18n.t(`zobel.features.${feature.id}Hint`)}</p>
              {#if feature.resolved.length > 0}
                <div class="links">
                  {#each feature.resolved as link (`${link.section}:${link.focus ?? ''}`)}
                    <!-- eslint-disable svelte/no-navigation-without-resolve -- resolved here -->
                    <a
                      class="link"
                      href={resolve(featureLinkPath(link))}
                      onclick={(event) => open(event, link)}
                    >
                      <span>{i18n.t(link.name)}</span>
                      <CaretRightIcon aria-hidden="true" />
                    </a>
                    <!-- eslint-enable svelte/no-navigation-without-resolve -->
                  {/each}
                </div>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </SettingsSection>
  {/each}
</AppPageShell>

<style>
  .intro {
    align-items: center;
    background: var(--primary-container);
    border-radius: var(--radius);
    color: var(--primary-on-container);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-300) var(--space-400);
    margin-bottom: var(--space-500);
    padding: var(--space-400);
  }

  .intro-icon {
    display: inline-flex;
    font-size: var(--size-x600);
  }

  .intro-copy {
    flex: 1 1 14rem;
    min-width: 0;
  }

  .intro h2 {
    font-size: var(--font-size-heading);
    line-height: var(--line-height-heading);
    margin: 0 0 var(--space-100);
  }

  .intro p {
    margin: 0;
  }

  .features {
    display: grid;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .feature {
    display: flex;
    gap: var(--space-300);
    padding: var(--space-300) var(--space-400);
  }

  .feature + .feature {
    box-shadow: inset 0 var(--border-width) 0 var(--bg-container-line);
  }

  .feature-icon {
    align-items: center;
    background: var(--surface-container);
    border-radius: var(--radii-pill);
    color: var(--primary-main);
    display: inline-flex;
    flex: 0 0 auto;
    font-size: var(--icon-size-small);
    height: 2.25rem;
    justify-content: center;
    width: 2.25rem;
  }

  /* New with the newest release: the mark in the accent colour, and the icon too. */
  .feature :global(.feature-new) {
    background: var(--primary-main);
    border-color: transparent;
    color: var(--primary-on-main);
  }

  .feature.fresh .feature-icon {
    background: var(--primary-main);
    color: var(--primary-on-main);
  }

  .feature-copy {
    display: grid;
    flex: 1;
    gap: var(--space-100);
    min-width: 0;
  }

  .feature-name {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  h3 {
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-medium);
    margin: 0;
  }

  .feature-copy p {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-100) var(--space-200);
  }

  .link {
    align-items: center;
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radii-pill);
    color: var(--primary-main);
    display: inline-flex;
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-medium);
    gap: var(--space-050);
    min-height: 2rem;
    padding: 0 var(--space-300);
    text-decoration: none;
  }

  .link:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .link:active {
    background: var(--surface-container-hover);
  }
</style>
