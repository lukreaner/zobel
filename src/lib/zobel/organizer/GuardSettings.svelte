<script lang="ts">
  import { agenda, guards } from './books.svelte.js';
  import { say } from './copy.js';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';
</script>

<div class="z-organizer" id="zobel-guard">
  <h3>{say('guard')}</h3>
  <div class="stack">
    {#each ['group', 'address', 'attachment'] as const as key (key)}
      <label class="check">
        <input
          type="checkbox"
          checked={guards()[key]}
          onchange={(e) => agenda.put('guard', { ...guards(), [key]: e.currentTarget.checked })}
        />
        {say(key)}
      </label>
    {/each}
  </div>
  <p class="hint">{say('guardHint')}</p>
  <SyncHint />
</div>
