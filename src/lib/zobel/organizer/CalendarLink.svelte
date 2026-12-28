<script lang="ts">
  import { resolve } from '$app/paths';
  import { collections, folders } from './books.svelte.js';
  import { say } from './copy.js';
  let { room, uid, title }: { room: string; uid: string; title: string } = $props();
  let key = $derived('event:' + JSON.stringify([room, uid]));
  let entry = $derived(collections.get(key));
  let folder = $derived(entry?.type === 'calendar' ? entry.folder : '');
  function choose(id: string) {
    collections.put(key, id ? { type: 'calendar', room, uid, title, folder: id } : null);
  }
</script>

{#if folders().length}
  <div class="private-link">
    <select
      aria-label={say('connect')}
      value={folder}
      onchange={(event) => choose(event.currentTarget.value)}
    >
      <option value="">{say('connect')}</option>
      {#each folders() as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
    </select>
    {#if folder}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path with query -->
      <a href={resolve('/(app)/inbox') + '?view=collections&folder=' + encodeURIComponent(folder)}>
        {say('open')}
      </a>{/if}
  </div>
{/if}

<style>
  .private-link {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  select {
    background: var(--surface-container);
    border: 1px solid var(--surface-container-line);
    border-radius: 0.5rem;
    color: inherit;
    font: inherit;
    max-width: 100%;
    min-width: 0;
    padding: var(--space-200);
  }
</style>
