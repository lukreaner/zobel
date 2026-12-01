<!--
  Settings → Developer → "Measure motion" (`recorder.svelte.ts`): start a recording, use the
  app, stop it from the pill at the top, and copy the result to send it on.
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import { copyText } from '#lib/platform/clipboard.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import { LONGEST_S, recorder, startRecording, stopRecording } from './recorder.svelte.js';
  import { summarize } from './summary.js';

  let copied = $state(false);
  let summary = $derived(recorder.result ? summarize(recorder.result) : null);

  function start(): void {
    copied = false;
    startRecording((seconds) => i18n.t('zobel.motionRecorder.pill', { seconds }));
  }

  async function copy(): Promise<void> {
    if (!recorder.result) return;
    await copyText(JSON.stringify(recorder.result));
    copied = true;
  }
</script>

<ul class="settings-rows">
  <SettingsRow
    id="zobel-motion-recorder"
    title={i18n.t('zobel.motionRecorder.title')}
    description={i18n.t('zobel.motionRecorder.hint', { seconds: LONGEST_S })}
  >
    {#if recorder.active}
      <Button size="small" onclick={stopRecording}>
        {i18n.t('zobel.motionRecorder.stop', { seconds: recorder.seconds })}
      </Button>
    {:else}
      <Button size="small" variant="primary" onclick={start}>
        {i18n.t('zobel.motionRecorder.start')}
      </Button>
    {/if}
  </SettingsRow>
  {#if summary && !recorder.active}
    <SettingsRow
      id="zobel-motion-recorder-result"
      title={i18n.t('zobel.motionRecorder.result', {
        frames: summary.frames,
        seconds: summary.seconds,
      })}
    >
      {#snippet description()}
        {i18n.t('zobel.motionRecorder.late', {
          late: summary.late,
          share: summary.frames > 0 ? Math.round((summary.late / summary.frames) * 100) : 0,
          refresh: summary.refreshMs,
          worst: summary.worst.map((gap) => `${String(Math.round(gap))} ms`).join(', '),
        })}
        {#if summary.topScripts.length > 0}
          <span class="scripts">
            {i18n.t('zobel.motionRecorder.scripts')}
            {#each summary.topScripts as script (script.what)}
              <code>{script.duration} ms {script.what}</code>
            {/each}
          </span>
        {/if}
      {/snippet}
      <Button size="small" onclick={() => void copy()}>
        {i18n.t(copied ? 'zobel.motionRecorder.copied' : 'zobel.motionRecorder.copy')}
      </Button>
    </SettingsRow>
  {/if}
</ul>

<style>
  .scripts {
    display: grid;
    gap: var(--space-050);
    margin-top: var(--space-100);
  }

  code {
    font-size: var(--font-size-small);
    overflow-wrap: anywhere;
  }
</style>
