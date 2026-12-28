<script lang="ts">
  import { personOf } from '../people/people.svelte.js';
  import { agenda, tasks } from './books.svelte.js';
  import { say } from './copy.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  let { roomId }: { roomId: string } = $props();
  let next = $derived(
    tasks().filter(
      (t) => t.lane === 'next' && (roomId === t.room || personOf(roomId)?.rooms.includes(t.room))
    )
  );
</script>

{#if next.length}
  <aside>
    {#each next as task (task.id)}
      <div>
        <span><strong>{say('private')}</strong> {task.note || task.text}</span>
        <Button size="small" variant="ghost" onclick={() => agenda.put(task.id, null)}>
          {say('done')}
        </Button>
      </div>
    {/each}
  </aside>
{/if}

<style>
  aside {
    background: var(--surface-container);
    border-radius: 0.7rem;
    font-size: var(--font-size-label);
    max-height: 7rem;
    overflow: auto;
    position: relative;
  }

  div {
    align-items: center;
    display: flex;
    gap: var(--space-200);
    padding: var(--space-100) var(--space-250);
  }

  span {
    flex: 1;
    overflow-wrap: anywhere;
  }

  strong {
    color: var(--primary-main);
    margin-inline-end: var(--space-100);
  }
</style>
