<!--
  Settings → Appearance: a picture of one's own in place of Zobel's logo inside the app
  (`custom-logo.svelte.ts`). The icon on the home screen or in the start menu stays Zobel's.
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import logo from './app-icons/sticker.svg';
  import { clearCustomLogo, customLogo, setCustomLogo } from './custom-logo.svelte.js';

  let input = $state<HTMLInputElement>();
  let failed = $state(false);
  let busy = $state(false);

  async function picked(event: Event): Promise<void> {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    (event.currentTarget as HTMLInputElement).value = '';
    if (!file) return;
    busy = true;
    failed = false;
    try {
      await setCustomLogo(file);
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
</script>

<ul class="settings settings-rows">
  <SettingsRow
    id="zobel-custom-logo"
    data-settings-focus="zobel-custom-logo"
    title={i18n.t('zobel.customLogo.title')}
    description={i18n.t(failed ? 'zobel.customLogo.failed' : 'zobel.customLogo.hint')}
    wide
  >
    <div class="custom-logo">
      <img
        class={['preview', { zobel: customLogo.url === null }]}
        src={customLogo.url ?? logo}
        alt={i18n.t('zobel.customLogo.preview')}
      />
      <input
        bind:this={input}
        class="file"
        type="file"
        accept="image/*"
        tabindex="-1"
        aria-hidden="true"
        onchange={(event) => void picked(event)}
      />
      <Button size="small" disabled={busy} onclick={() => input?.click()}>
        {i18n.t('zobel.customLogo.choose')}
      </Button>
      {#if customLogo.url !== null}
        <Button size="small" variant="ghost" onclick={clearCustomLogo}>
          {i18n.t('zobel.customLogo.reset')}
        </Button>
      {/if}
    </div>
  </SettingsRow>
</ul>

<style>
  .custom-logo {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  .preview {
    border-radius: 50%;
    flex: none;
    height: 2.5rem;
    object-fit: cover;
    width: 2.5rem;
  }

  .preview.zobel {
    object-view-box: inset(12%);
  }

  .file {
    display: none;
  }
</style>
