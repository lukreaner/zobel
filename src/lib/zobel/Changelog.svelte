<!--
  What changed, on Settings → About: for each of the latest releases what Zobel changed and what
  came from Sable with it. The data is `zobel/changelog.json`, which the release writes; see
  `changelog.ts`.
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import { formatDate } from '#lib/ui/date-time.js';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';

  import {
    changeCount,
    groupLabel,
    inlineParts,
    loadChangelog,
    type ChangeGroup,
    type Release,
  } from './changelog.js';
  import { backGestureSeen } from './motion/back-gesture.js';

  let releases = $state.raw<Release[]>([]);

  $effect(() => {
    let current = true;
    loadChangelog().then(
      (loaded) => {
        if (current) releases = loaded;
      },
      (error: unknown) => {
        console.debug('[zobel] the changelog could not be loaded', error);
      }
    );
    return () => {
      current = false;
    };
  });

  /**
   * What Android has told of its back gestures since the app started. Whether a phone announces
   * the gesture while it is under way can only be seen on that phone, so it is said here.
   */
  const backSeen = backGestureSeen();

  /** Noon, so that the day is the same in every time zone. */
  function day(date: string): string {
    return formatDate(Date.parse(`${date}T12:00:00`));
  }

  function basedOn(release: Release): string | null {
    const { version, commit } = release.sable;
    if (version === null) return null;
    return commit === null
      ? i18n.t('zobel.changelogBasedOn', { version })
      : i18n.t('zobel.changelogBasedOnCommit', { version, commit: commit.slice(0, 9) });
  }
</script>

{#snippet groups(list: ChangeGroup[])}
  {#each list as group, position (position)}
    {@const label = groupLabel(group.title)}
    {#if group.title !== ''}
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
{/snippet}

{#if releases.length > 0}
  <SettingsSection
    class="zobel-changelog"
    title={i18n.t('zobel.changelog')}
    description={i18n.t('zobel.changelogHint')}
    headingId="zobel-changelog"
  >
    {#each releases as release, index (release.version)}
      {@const based = basedOn(release)}
      {@const sableCount = release.fromSable.reduce(
        (count, block) => count + changeCount(block.groups),
        0
      )}
      <details class="release" open={index === 0}>
        <summary>
          <span class="version">Zobel {release.version}</span>
          {#if release.date}<time datetime={release.date}>{day(release.date)}</time>{/if}
        </summary>
        <div class="release-body">
          {#if based}<p class="based">{based}</p>{/if}

          <h4>{i18n.t('zobel.changelogZobel')}</h4>
          {#if release.zobel.length > 0}
            {@render groups(release.zobel)}
          {:else}
            <p class="none">{i18n.t('zobel.changelogZobelNone')}</p>
          {/if}

          <h4>
            {i18n.t('zobel.changelogSable')}
            {#if sableCount > 0}<span class="count">{sableCount}</span>{/if}
          </h4>
          {#each release.fromSable as block, position (position)}
            <p class="sable-release">
              {#if block.version === null}
                {i18n.t('zobel.changelogSableUnreleased')}
              {:else}
                Sable {block.version}{#if block.date}
                  <time datetime={block.date}>{day(block.date)}</time>{/if}
              {/if}
            </p>
            {@render groups(block.groups)}
          {:else}
            <p class="none">{i18n.t('zobel.changelogSableNone')}</p>
          {/each}
        </div>
      </details>
    {/each}
    {#if backSeen}
      <p class="back-seen">
        {i18n.t('zobel.backGestureSeen', {
          announced: backSeen.announced,
          followed: backSeen.followed,
          moves: backSeen.moves,
          ended: backSeen.ended,
        })}
        {#if backSeen.last === 'nothing'}{i18n.t('zobel.backGestureLastNothing')}{/if}
        {#if backSeen.last === 'covered'}{i18n.t('zobel.backGestureLastCovered')}{/if}
        {#if backSeen.last === 'off'}{i18n.t('zobel.backGestureLastOff')}{/if}
      </p>
    {/if}
  </SettingsSection>
{/if}

<style>
  .back-seen {
    border-block-start: var(--border-width) solid var(--bg-container-line);
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
    padding-block: var(--space-300);
  }

  .release {
    border-block-start: var(--border-width) solid var(--bg-container-line);
  }

  .release:first-child {
    border-block-start: 0;
  }

  summary {
    align-items: baseline;
    cursor: pointer;
    display: flex;
    gap: var(--space-300);
    justify-content: space-between;
    list-style: none;
    padding: var(--space-300) 0;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::before {
    content: '›';
    flex: none;
    transition: rotate var(--motion-fast) var(--motion-easing-standard);
  }

  .release[open] > summary::before {
    rotate: 90deg;
  }

  .version {
    flex: 1;
    font-weight: var(--font-weight-bold);
  }

  time,
  .based,
  .none,
  .count {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .release-body {
    display: grid;
    gap: var(--space-200);
    padding-block-end: var(--space-400);
    padding-inline-start: var(--space-400);
  }

  .based,
  .none,
  .sable-release {
    margin: 0;
  }

  h4 {
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-bold);
    margin: var(--space-300) 0 0;
  }

  .count {
    font-weight: var(--font-weight-500);
    margin-inline-start: var(--space-100);
  }

  .sable-release {
    font-weight: var(--font-weight-500);
  }

  h5 {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-500);
    letter-spacing: 0.06em;
    margin: var(--space-100) 0 0;
    text-transform: uppercase;
  }

  ul {
    display: grid;
    gap: var(--space-200);
    margin: 0;
    padding-inline-start: var(--space-400);
  }

  li {
    line-height: var(--line-height-body);
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  code {
    font-size: 0.92em;
  }
</style>
