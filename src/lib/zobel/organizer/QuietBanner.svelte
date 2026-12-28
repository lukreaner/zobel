<script lang="ts">
  import MoonIcon from 'phosphor-svelte/lib/MoonIcon';
  import { active, activate } from './quiet.svelte.js';
  import { say } from './copy.js';

  const rule = $derived(active());
</script>

{#if rule}
  <button type="button" onclick={() => activate('', 60)} title={say('pause')}>
    <MoonIcon aria-hidden="true" />
    <span>{rule.profile.name} · {say('pause')}</span>
  </button>
{/if}

<style>
  button {
    align-items: center;
    background: var(--surface-var-container);
    border: none;
    border-radius: var(--radius);
    box-sizing: border-box;
    color: var(--surface-on-container);
    cursor: pointer;
    display: flex;
    flex: none;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-200);
    justify-content: center;
    min-height: var(--control-height-medium);
    min-width: 0;
    padding: var(--space-200);
    width: 100%;
  }

  button:hover {
    background: var(--surface-container-hover);
  }

  button:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
  }

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
