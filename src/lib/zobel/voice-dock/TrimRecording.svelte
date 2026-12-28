<script lang="ts">
  import { onMount } from 'svelte';
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon';
  import StopIcon from 'phosphor-svelte/lib/StopIcon';
  import PaperPlaneTiltIcon from 'phosphor-svelte/lib/PaperPlaneTiltIcon';
  import { i18n } from '#lib/i18n.js';
  import { formatClockDuration } from '#lib/ui/clock-duration.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import DialogFrame from '#lib/ui/primitives/DialogFrame.svelte';
  import { clipLevels, decodeRecording, trimRecording } from './trim.js';

  let {
    file,
    onSend,
    onCancel,
  }: {
    file: File;
    onSend: (clip: File) => void;
    onCancel: () => void;
  } = $props();

  const controller = new AbortController();
  let context: AudioContext | undefined;
  let player = $state.raw<AudioBufferSourceNode>();
  let buffer = $state.raw<AudioBuffer>();
  let start = $state(0);
  let end = $state(0);
  let failed = $state(false);
  let encoding = $state(false);
  const bars = $derived(buffer ? clipLevels(buffer.getChannelData(0)) : []);
  const length = $derived(buffer?.duration ?? 0);
  const min = $derived(Math.min(length, 0.1));

  function time(seconds: number) {
    const tenths = Math.round(seconds * 10);
    return formatClockDuration(Math.floor(tenths / 10)) + '.' + String(tenths % 10);
  }

  function stop() {
    player?.stop();
    player = undefined;
  }

  function toggle() {
    if (player) return stop();
    if (!buffer) return;
    try {
      context ??= new AudioContext();
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.onended = () => {
        if (player === node) player = undefined;
      };
      player = node;
      node.start(0, start, end - start);
    } catch {
      player = undefined;
      failed = true;
    }
  }

  async function send() {
    if (!buffer || encoding) return;
    stop();
    encoding = true;
    try {
      const clip = await trimRecording(buffer, start, end, controller.signal);
      if (!controller.signal.aborted) onSend(clip);
    } catch {
      if (!controller.signal.aborted) {
        encoding = false;
        failed = true;
      }
    }
  }

  onMount(() => {
    void decodeRecording(file)
      .then((decoded) => {
        if (controller.signal.aborted) return;
        buffer = decoded;
        end = decoded.duration;
      })
      .catch(() => {
        failed = true;
      });
    return () => {
      controller.abort();
      stop();
      void context?.close();
    };
  });
</script>

<DialogFrame
  open
  variant="verification"
  label={i18n.t('zobel.speechTools.clip')}
  onOpenChange={(open) => {
    if (!open) onCancel();
  }}
>
  <section class="trim">
    <h2>{i18n.t('zobel.speechTools.clip')}</h2>
    {#if failed}
      <p role="alert">{i18n.t('zobel.speechTools.trimError')}</p>
    {:else if buffer}
      <div class="peaks" aria-hidden="true">
        {#each bars as amplitude, index (index)}
          <span
            class={{
              selected:
                (index * length) / bars.length >= start && (index * length) / bars.length < end,
            }}
            style:block-size={String(Math.max(4, amplitude * 100)) + '%'}
          ></span>
        {/each}
      </div>
      <label>
        {i18n.t('zobel.speechTools.from')}
        <input
          type="range"
          min="0"
          max={length}
          step="0.05"
          disabled={encoding}
          value={start}
          aria-valuetext={time(start)}
          oninput={(event) => {
            stop();
            start = Math.min(end - min, event.currentTarget.valueAsNumber);
            event.currentTarget.value = String(start);
          }}
        />
        <span>{time(start)}</span>
      </label>
      <label>
        {i18n.t('zobel.speechTools.to')}
        <input
          type="range"
          min="0"
          max={length}
          step="0.05"
          disabled={encoding}
          value={end}
          aria-valuetext={time(end)}
          oninput={(event) => {
            stop();
            end = Math.min(length, Math.max(start + min, event.currentTarget.valueAsNumber));
            event.currentTarget.value = String(end);
          }}
        />
        <span>{time(end)}</span>
      </label>
      <Button disabled={encoding} onclick={toggle}>
        {#if player}<StopIcon />{i18n.t('zobel.speechTools.pause')}{:else}<PlayIcon />{i18n.t(
            'zobel.speechTools.preview'
          )}{/if}
        · {time(end - start)}
      </Button>
    {:else}
      <p role="status">{i18n.t('zobel.speechTools.decoding')}</p>
    {/if}
    <footer>
      <Button variant="ghost" onclick={onCancel}>{i18n.t('common.cancel')}</Button>
      {#if failed}
        <Button onclick={() => onSend(file)}>{i18n.t('zobel.speechTools.original')}</Button>
      {:else}
        <Button
          variant="primary"
          loading={encoding}
          disabled={!buffer || encoding}
          onclick={() => void send()}
        >
          <PaperPlaneTiltIcon />{i18n.t('zobel.voiceSend')}
        </Button>
      {/if}
    </footer>
  </section>
</DialogFrame>

<style>
  .trim {
    display: grid;
    gap: var(--space-300);
    inline-size: 24rem;
  }

  h2 {
    font-size: var(--font-size-heading);
    margin: 0;
  }

  .peaks {
    align-items: center;
    block-size: 4rem;
    display: flex;
    gap: var(--border-width);
  }

  label span {
    text-align: end;
  }

  .peaks span {
    background: var(--surface-container-line);
    border-radius: var(--radius-pill);
    flex: 1;
  }

  .peaks .selected {
    background: var(--primary-main);
  }

  label {
    align-items: center;
    display: grid;
    font-variant-numeric: tabular-nums;
    gap: var(--space-150);
    grid-template-columns: 4rem minmax(0, 1fr) 4.5rem;
  }

  input {
    accent-color: var(--primary-main);
    margin: 0;
    min-inline-size: 0;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    justify-content: flex-end;
  }
</style>
