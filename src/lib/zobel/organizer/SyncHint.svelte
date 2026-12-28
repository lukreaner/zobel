<script lang="ts">
  import { accountSync } from '#lib/settings/account-sync.svelte.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { sealing } from '../sealing.svelte.js';
  import { collections, agenda, styles } from './books.svelte.js';
  import { say } from './copy.js';
</script>

<small role="status">
  {say(
    !preferences.settingsSync
      ? 'local'
      : !sealing.possible
        ? 'locked'
        : accountSync.status === 'error'
          ? 'syncError'
          : accountSync.status === 'syncing'
            ? 'syncing'
            : 'sealed'
  )}
</small>

{#if collections.storageError || agenda.storageError || styles.storageError}
  <small role="alert">{say('storageError')}</small>
{/if}
