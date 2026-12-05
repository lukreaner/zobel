<!--
  A short setup of what Zobel adds, shown once after the first start (`welcome.svelte.ts`): the
  look, the motion and three choices about chats. Everything here is an ordinary setting, so it
  changes the same values as the settings do, and Settings → "New in Zobel" lists it all again.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ChatsCircleIcon from 'phosphor-svelte/lib/ChatsCircleIcon';
  import GiftIcon from 'phosphor-svelte/lib/GiftIcon';
  import HandTapIcon from 'phosphor-svelte/lib/HandTapIcon';
  import ChecksIcon from 'phosphor-svelte/lib/ChecksIcon';
  import ListIcon from 'phosphor-svelte/lib/ListIcon';
  import SidebarSimpleIcon from 'phosphor-svelte/lib/SidebarSimpleIcon';
  import RowsIcon from 'phosphor-svelte/lib/RowsIcon';

  import { i18n } from '#lib/i18n.js';
  import { isAndroid } from '#lib/platform/os.js';
  import { afterOverlayPops } from '#lib/platform/overlay-back.svelte.js';
  import type { Preferences } from '#lib/settings/definitions.js';
  import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import OptionCards from '#lib/ui/primitives/OptionCards.svelte';
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import { chooseChatLook } from '../chat-look.svelte.js';
  import LookSketch from './LookSketch.svelte';
  import UpdateNotes from './UpdateNotes.svelte';
  import { finishWelcome, welcome, welcomeIfDue } from './welcome.svelte.js';

  const STEPS = ['look', 'motion', 'chats', 'done'] as const;
  type Step = (typeof STEPS)[number];

  let index = $state(0);
  let step = $derived<Step>(STEPS[index] ?? 'done');

  $effect(() => {
    welcomeIfDue();
  });

  $effect(() => {
    if (welcome.open) index = 0;
  });

  type Toggle =
    | 'zobelMotion'
    | 'keyboardMotion'
    | 'manualReadReceipts'
    | 'hideBridgeMessages'
    | 'chatListStatus';

  const CHAT_TOGGLES: readonly Toggle[] = [
    'manualReadReceipts',
    'hideBridgeMessages',
    'chatListStatus',
  ];

  function chooseLook(look: Preferences['chatLook']): void {
    setPreference('chatLook', look);
    chooseChatLook(look);
  }

  function toggle(key: Toggle, value: boolean): void {
    setPreference(key, value);
  }

  function next(): void {
    if (index < STEPS.length - 1) index += 1;
    else finishWelcome();
  }

  function back(): void {
    if (index > 0) index -= 1;
  }

  function showEverything(): void {
    finishWelcome();
    // Closing gives back the history entry the sheet held; go on once it is gone.
    void afterOverlayPops().then(() => goto(resolve('settings/zobel')));
  }
</script>

{#snippet toggleRow(key: Toggle)}
  <SettingsRow
    title={i18n.t(`zobel.welcome.toggles.${key}`)}
    description={i18n.t(`zobel.welcome.toggles.${key}Hint`)}
    control="zobel-welcome-{key}"
  >
    <Switch
      id="zobel-welcome-{key}"
      label={i18n.t(`zobel.welcome.toggles.${key}`)}
      checked={preferences[key]}
      onCheckedChange={(checked) => toggle(key, checked)}
    />
  </SettingsRow>
{/snippet}

{#snippet content(desktop: boolean)}
  <div class={['zobel-welcome', { sheet: !desktop }]} data-step={step}>
    <header>
      <span class="icon" aria-hidden="true">
        {#if step === 'look'}<ChatsCircleIcon />
        {:else if step === 'motion'}<HandTapIcon />
        {:else if step === 'chats'}<ChecksIcon />
        {:else}<GiftIcon />{/if}
      </span>
      {#if step === 'look'}
        <p class="kicker">{i18n.t('zobel.welcome.kicker')}</p>
      {/if}
      <h2>{i18n.t(`zobel.welcome.${step}Title`)}</h2>
      <p class="hint">{i18n.t(`zobel.welcome.${step}Hint`)}</p>
    </header>

    <div class="body">
      {#if step === 'look'}
        <div class="looks" role="radiogroup" aria-label={i18n.t('zobel.chatLook')}>
          {#each ['messenger', 'sable'] as const as look (look)}
            <button
              type="button"
              role="radio"
              aria-checked={preferences.chatLook === look}
              class={['look', { selected: preferences.chatLook === look }]}
              onclick={() => chooseLook(look)}
            >
              <LookSketch {look} menu={preferences.chatLookMenu} />
              <span class="look-name">
                {i18n.t(look === 'messenger' ? 'zobel.chatLookMessenger' : 'zobel.chatLookSable')}
              </span>
              <span class="look-hint">{i18n.t(`zobel.welcome.${look}Hint`)}</span>
            </button>
          {/each}
        </div>
        {#if preferences.chatLook === 'messenger'}
          <OptionCards
            label={i18n.t('zobel.chatLookMenu')}
            value={preferences.chatLookMenu}
            options={[
              {
                value: 'bottom',
                label: i18n.t('zobel.chatLookMenuBottom'),
                hint: i18n.t('zobel.welcome.menuBottomHint'),
                icon: RowsIcon,
              },
              {
                value: 'top',
                label: i18n.t('zobel.chatLookMenuTop'),
                hint: i18n.t('zobel.welcome.menuTopHint'),
                icon: ListIcon,
              },
              {
                value: 'rail',
                label: i18n.t('zobel.chatLookMenuRail'),
                hint: i18n.t('zobel.welcome.menuRailHint'),
                icon: SidebarSimpleIcon,
              },
            ]}
            onSelect={(value) => setPreference('chatLookMenu', value)}
          />
        {/if}
      {:else if step === 'motion'}
        <ul class="settings-rows">
          {@render toggleRow('zobelMotion')}
          {#if preferences.zobelMotion && isAndroid()}
            {@render toggleRow('keyboardMotion')}
          {/if}
        </ul>
        {#if preferences.zobelMotion}
          <div class="physics" role="group" aria-labelledby="zobel-welcome-physics">
            <p class="physics-name" id="zobel-welcome-physics">{i18n.t('zobel.messagePhysics')}</p>
            <OptionCards
              label={i18n.t('zobel.messagePhysics')}
              value={preferences.messagePhysics}
              options={(['off', 'light', 'medium', 'strong'] as const).map((value) => ({
                value,
                label: i18n.t(
                  `zobel.messagePhysics${value.charAt(0).toUpperCase()}${value.slice(1)}`
                ),
              }))}
              onSelect={(value) => setPreference('messagePhysics', value)}
            />
            <p class="caption">{i18n.t('zobel.welcome.physicsCaption')}</p>
          </div>
        {/if}
      {:else if step === 'chats'}
        <ul class="settings-rows">
          {#each CHAT_TOGGLES as key (key)}
            {@render toggleRow(key)}
          {/each}
        </ul>
      {:else}
        <ul class="done-list">
          <li>{i18n.t('zobel.welcome.doneAi')}</li>
          <li>{i18n.t('zobel.welcome.doneSearch')}</li>
          <li>{i18n.t('zobel.welcome.doneChangelog')}</li>
        </ul>
        <Button variant="secondary" block onclick={showEverything}>
          {i18n.t('zobel.welcome.showEverything')}
        </Button>
      {/if}
    </div>

    <footer>
      <ol
        class="dots"
        aria-label={i18n.t('zobel.welcome.progress', { step: index + 1, count: STEPS.length })}
      >
        {#each STEPS as name, at (name)}
          <li class={{ current: at === index, past: at < index }}></li>
        {/each}
      </ol>
      <div class="actions">
        {#if index === 0}
          <Button variant="ghost" onclick={finishWelcome}>{i18n.t('zobel.welcome.skip')}</Button>
        {:else}
          <Button variant="ghost" onclick={back}>{i18n.t('common.back')}</Button>
        {/if}
        <Button variant="primary" onclick={next}>
          {i18n.t(step === 'done' ? 'zobel.welcome.start' : 'auth.continue')}
        </Button>
      </div>
    </footer>
  </div>
{/snippet}

<ResponsiveDialog
  bind:open={
    () => welcome.open,
    (open) => {
      if (open) welcome.open = true;
      else finishWelcome();
    }
  }
  label={i18n.t('zobel.welcome.label')}
  closeLabel={i18n.t('common.close')}
  children={content}
  expandable
/>

<!-- After an update instead of the welcome: what came with it (`update-notes.svelte.ts`). -->
<UpdateNotes />

<style>
  .zobel-welcome {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--space-400);
    max-height: min(44rem, calc(100dvh - 4rem));
    min-height: 0;
    overflow: hidden auto;
    padding: var(--space-500);
    width: min(30rem, calc(100vw - 2rem));
  }

  .zobel-welcome.sheet {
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

  .hint,
  .caption {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .body {
    display: grid;
    gap: var(--space-300);
  }

  .body :global(.settings-rows) {
    background: var(--surface-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-inner);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  /* The list menu's choices, one below the other: each has an icon and a sentence, which three
     side by side on a phone squeezed past the edges of their cards. */
  .body :global(.option-cards) {
    grid-template-columns: minmax(0, 1fr);
  }

  .body :global(.option-card-text) {
    overflow-wrap: anywhere;
  }

  .physics {
    display: grid;
    gap: var(--space-100);
  }

  .physics-name {
    font-weight: var(--font-weight-medium);
    margin: 0;
  }

  .physics :global(.option-cards) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .physics :global(.option-card) {
    justify-content: center;
    padding-inline: var(--space-100);
    text-align: center;
  }

  .looks {
    display: grid;
    gap: var(--space-200);
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .look {
    background: var(--surface-container);
    border: var(--border-width-400) solid var(--surface-container-line);
    border-radius: var(--radius);
    color: var(--surface-on-container);
    cursor: pointer;
    display: grid;
    font: inherit;
    gap: var(--space-100);
    padding: var(--space-200);
    text-align: start;
  }

  .look.selected {
    border-color: var(--primary-main);
  }

  .look:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .look-name {
    font-weight: var(--font-weight-medium);
  }

  .look-hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .done-list {
    display: grid;
    gap: var(--space-200);
    margin: 0;
    padding-inline-start: var(--space-500);
  }

  footer {
    align-items: center;
    display: flex;
    gap: var(--space-300);
    justify-content: space-between;
    margin-top: auto;
  }

  .dots {
    display: flex;
    gap: var(--space-100);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .dots li {
    background: var(--surface-container-line);
    border-radius: var(--radii-pill);
    height: 0.5rem;
    width: 0.5rem;
  }

  .dots li.past {
    background: color-mix(in srgb, var(--primary-main) 45%, transparent);
  }

  .dots li.current {
    background: var(--primary-main);
    width: 1.25rem;
  }

  .actions {
    display: flex;
    gap: var(--space-200);
  }

  @media (prefers-reduced-motion: no-preference) {
    .dots li {
      transition:
        width var(--motion-fast) var(--motion-easing-standard),
        background-color var(--motion-fast) var(--motion-easing-standard);
    }
  }
</style>
