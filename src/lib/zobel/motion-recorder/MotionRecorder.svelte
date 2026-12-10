<!--
  Settings → Developer → "Measure motion" (`recorder.svelte.ts`): start a recording, use the
  app, stop it from the pill at the top, and copy or save the result to send it on. Or let it
  record in the background all along, and save what is there when something stuttered.
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import { copyText } from '#lib/platform/clipboard.js';
  import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import '#lib/ui/primitives/settings-row.css';

  import {
    LONGEST_S,
    recorder,
    saveRecording,
    startRecording,
    stopRecording,
    takeSnapshot,
  } from './recorder.svelte.js';
  import { summarize, type Recording } from './summary.js';

  let copied = $state(false);
  let saved = $state<'saved' | 'failed' | null>(null);
  let summary = $derived(recorder.result ? summarize(recorder.result) : null);

  /** Saves a recording, and says how it went. */
  async function save(recording: Recording | null): Promise<void> {
    if (!recording) return;
    const outcome = await saveRecording(recording);
    if (outcome === 'saved') saved = 'saved';
    else if (outcome === 'failed') saved = 'failed';
  }

  function stopFromPill(): void {
    stopRecording();
    offerSave();
  }

  /** The recording ended, perhaps on another page: the file can be saved from the toast. */
  function offerSave(): void {
    toasts.undoable(i18n.t('zobel.motionRecorder.stopped'), {
      label: i18n.t('zobel.motionRecorder.save'),
      onUndo: () => void save(recorder.result),
    });
  }

  function start(): void {
    copied = false;
    saved = null;
    startRecording((seconds) => i18n.t('zobel.motionRecorder.pill', { seconds }), stopFromPill);
  }

  async function copy(): Promise<void> {
    if (!recorder.result) return;
    await copyText(JSON.stringify(recorder.result));
    copied = true;
  }
</script>

<ul class="settings-rows">
  <SettingsRow
    id="zobel-motion-recorder-always"
    title={i18n.t('zobel.motionRecorder.always')}
    description={i18n.t('zobel.motionRecorder.alwaysHint')}
    control="zobel-motion-recorder-always-switch"
  >
    <Switch
      id="zobel-motion-recorder-always-switch"
      label={i18n.t('zobel.motionRecorder.always')}
      checked={preferences.motionRecordAlways}
      onCheckedChange={(checked) => {
        if (checked) stopRecording();
        const had = recorder.background;
        setPreference('motionRecordAlways', checked);
        // Turned off, the recording ends here, and what it has can be saved.
        if (!checked && had) offerSave();
      }}
    />
  </SettingsRow>
  <SettingsRow
    id="zobel-motion-recorder"
    title={i18n.t('zobel.motionRecorder.title')}
    description={recorder.background
      ? i18n.t('zobel.motionRecorder.running')
      : i18n.t('zobel.motionRecorder.hint', { seconds: LONGEST_S })}
  >
    {#if recorder.background}
      <Button
        size="small"
        variant="primary"
        onclick={() => {
          saved = null;
          void save(takeSnapshot());
        }}
      >
        {i18n.t('zobel.motionRecorder.snapshot')}
      </Button>
    {:else if recorder.active}
      <Button size="small" onclick={stopRecording}>
        {i18n.t('zobel.motionRecorder.stop', { seconds: recorder.seconds })}
      </Button>
    {:else}
      <Button size="small" variant="primary" onclick={start}>
        {i18n.t('zobel.motionRecorder.start')}
      </Button>
    {/if}
  </SettingsRow>
  {#if summary && !(recorder.active && !recorder.background)}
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
      <span class="actions">
        <Button size="small" onclick={() => void copy()}>
          {i18n.t(copied ? 'zobel.motionRecorder.copied' : 'zobel.motionRecorder.copy')}
        </Button>
        <Button size="small" onclick={() => void save(recorder.result)}>
          {i18n.t(
            saved === 'saved'
              ? 'zobel.motionRecorder.saved'
              : saved === 'failed'
                ? 'zobel.motionRecorder.saveFailed'
                : 'zobel.motionRecorder.save'
          )}
        </Button>
      </span>
    </SettingsRow>
  {/if}
</ul>

<style>
  .scripts {
    display: grid;
    gap: var(--space-050);
    margin-top: var(--space-100);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  code {
    font-size: var(--font-size-small);
    overflow-wrap: anywhere;
  }
</style>
