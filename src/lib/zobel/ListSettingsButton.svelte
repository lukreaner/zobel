<script lang="ts">
  import GearIcon from 'phosphor-svelte/lib/GearIcon';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';

  import { i18n } from '#lib/i18n.js';
  import PanelHeaderButton from '#lib/ui/primitives/PanelHeaderButton.svelte';

  /*
   * A gear at the top of the chat list on a phone, where the settings otherwise sit behind the
   * profile tab. The desktop has one in its side bar already, so it shows on a phone alone.
   */
  function openSettings(): void {
    void goto(resolve('/(app)/settings'));
  }
</script>

<PanelHeaderButton
  class="zobel-list-settings selection-open"
  label={i18n.t('nav.settings')}
  onclick={openSettings}
>
  <GearIcon />
</PanelHeaderButton>

<style>
  @media (--app-layout) {
    :global(.zobel-list-settings) {
      display: none;
    }
  }
</style>
