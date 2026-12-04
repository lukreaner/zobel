<!--
  Settings → Sidebar → "Bottom bar": which pages the phone's bottom bar offers, and in which
  order (`bottom-bar.ts`). "Chats" always comes first and the account last.
-->
<script lang="ts">
  import ArrowDownIcon from 'phosphor-svelte/lib/ArrowDownIcon';
  import ArrowUpIcon from 'phosphor-svelte/lib/ArrowUpIcon';
  import ChatsIcon from 'phosphor-svelte/lib/ChatsIcon';

  import { i18n } from '#lib/i18n.js';
  import { setPreference } from '#lib/settings/preferences.svelte.js';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import { BOTTOM_TABS, bottomTabs, toolOf, type BottomTab } from './bottom-bar.js';

  let chosen = $derived(bottomTabs());
  /** The chosen pages in their order, then the others. */
  let rows = $derived([...chosen, ...BOTTOM_TABS.filter((tab) => !chosen.includes(tab))]);

  function store(tabs: readonly BottomTab[]): void {
    setPreference('bottomBarTabs', tabs.join(','));
  }

  function toggle(tab: BottomTab, on: boolean): void {
    store(on ? [...chosen, tab] : chosen.filter((entry) => entry !== tab));
  }

  function move(tab: BottomTab, by: -1 | 1): void {
    const tabs = [...chosen];
    const from = tabs.indexOf(tab);
    const to = from + by;
    if (from < 0 || to < 0 || to >= tabs.length) return;
    [tabs[from], tabs[to]] = [tabs[to], tabs[from]];
    store(tabs);
  }
</script>

<ul class="settings settings-rows">
  <SettingsRow
    id="zobel-bottom-bar"
    data-settings-focus="zobel-bottom-bar"
    title={i18n.t('zobel.bottomBar.title')}
    description={i18n.t('zobel.bottomBar.hint')}
    wide
  >
    <ol class="bottom-tabs" aria-label={i18n.t('zobel.bottomBar.title')}>
      <li class="bottom-tab fixed">
        <span class="tab-icon" aria-hidden="true"><ChatsIcon /></span>
        <span class="tab-name">{i18n.t('nav.messages')}</span>
        <span class="tab-note">{i18n.t('zobel.bottomBar.always')}</span>
      </li>
      {#each rows as tab (tab)}
        {@const tool = toolOf(tab)}
        {@const on = chosen.includes(tab)}
        {@const index = chosen.indexOf(tab)}
        <li class={['bottom-tab', { off: !on }]}>
          <span class="tab-icon" aria-hidden="true"><tool.icon /></span>
          <span class="tab-name">{i18n.t(tool.label)}</span>
          <span class={['tab-moves', { hidden: !on }]}>
            <IconButton
              variant="ghost"
              size="small"
              label={i18n.t('zobel.bottomBar.up', { name: i18n.t(tool.label) })}
              disabled={!on || index === 0}
              onclick={() => move(tab, -1)}
            >
              <ArrowUpIcon />
            </IconButton>
            <IconButton
              variant="ghost"
              size="small"
              label={i18n.t('zobel.bottomBar.down', { name: i18n.t(tool.label) })}
              disabled={!on || index === chosen.length - 1}
              onclick={() => move(tab, 1)}
            >
              <ArrowDownIcon />
            </IconButton>
          </span>
          <Switch
            label={i18n.t(tool.label)}
            checked={on}
            onCheckedChange={(checked) => toggle(tab, checked)}
          />
        </li>
      {/each}
    </ol>
  </SettingsRow>
</ul>

<style>
  .bottom-tabs {
    display: flex;
    flex-direction: column;
    gap: var(--space-100);
    list-style: none;
    margin: 0;
    padding: 0;
    width: 100%;
  }

  .bottom-tab {
    align-items: center;
    display: flex;
    gap: var(--space-200);
    min-height: var(--control-height-medium);
  }

  .tab-name {
    flex: 1;
  }

  .bottom-tab.off .tab-name,
  .bottom-tab.off .tab-icon {
    opacity: 0.6;
  }

  .tab-moves {
    display: inline-flex;
  }

  /* Kept in place, so every switch lines up. */
  .tab-moves.hidden {
    visibility: hidden;
  }

  .tab-note {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }
</style>
