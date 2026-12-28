<!--
  Under a voice message: the button that transcribes it, its progress, and the transcript,
  which folds away. Synced transcripts remain readable with speech recognition off.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon';
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
  import SubtitlesIcon from 'phosphor-svelte/lib/SubtitlesIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';

  import type { VoiceControls } from '../voice-dock/silence.js';
  import TranscriptPassages from './TranscriptPassages.svelte';
  import { errorMessage } from './messages.js';
  import { activeEngine, transcribesByItself } from './settings.svelte.js';
  import {
    cancelTranscription,
    claimAutomatic,
    claimLegacyTranscript,
    transcriptSync,
    failureOf,
    jobOf,
    setCollapsed,
    transcribe,
    transcriptOf,
  } from './transcripts.svelte.js';

  interface Props {
    eventId: string;
    source: string;
    mime: string | null;
    /** Recorded by the reader, for "Transcribe automatically". */
    own?: boolean;
    durationMs?: number | null;
    controls?: VoiceControls;
    onQuote?: (text: string) => boolean;
  }

  let { eventId, source, mime, own = false, durationMs, controls, onQuote }: Props = $props();
  const core = useCoreClient();

  let transcript = $derived(transcriptOf(eventId));
  let job = $derived(jobOf(eventId));
  let failure = $derived(failureOf(eventId));
  let engine = $derived(activeEngine());
  let open = $derived(transcript ? !transcript.collapsed : false);
  const textId = $props.id();

  function start(): void {
    void transcribe(core, { eventId, source, mime });
  }

  $effect(() => {
    const id = eventId;
    untrack(() => claimLegacyTranscript(id));
  });

  // "Transcribe automatically" (Settings → AI): once a voice message is drawn, it is queued by
  // itself, once per message and session, so a cancelled or failed one waits for a tap.
  $effect(() => {
    if (transcriptSync.enabled && transcriptSync.status === 'busy') return;
    if (!transcribesByItself(own) || transcript || job || failure) return;
    if (!claimAutomatic(eventId)) return;
    untrack(start);
  });
</script>

{#if transcript}
  <div class="voice-transcript card">
    <button
      type="button"
      class="transcript-toggle"
      aria-expanded={open}
      aria-controls={textId}
      onclick={() => setCollapsed(eventId, open)}
    >
      <SubtitlesIcon aria-hidden="true" />
      <span>{i18n.t('zobel.ai.transcript')}</span>
      <CaretDownIcon
        class={open ? 'transcript-caret open' : 'transcript-caret'}
        aria-hidden="true"
      />
    </button>
    {#if open}
      <div class="transcript-text" id={textId}>
        {#if transcript.text}
          {#key eventId}
            <TranscriptPassages
              text={transcript.text}
              cues={transcript.cues}
              {durationMs}
              {controls}
              {onQuote}
            />
          {/key}
        {:else}
          <em>{i18n.t('zobel.ai.nothingHeard')}</em>
        {/if}
      </div>
    {/if}
  </div>
{:else if job}
  <div class="voice-transcript working" aria-live="polite">
    <span class="transcript-status">
      {#if !job.started}
        {i18n.t('zobel.ai.waiting')}
      {:else if job.progress !== null && job.progress > 0}
        {i18n.t('zobel.ai.transcribingPercent', { percent: Math.round(job.progress) })}
      {:else}
        {i18n.t('zobel.ai.transcribing')}
      {/if}
    </span>
    <span class="transcript-bar" aria-hidden="true">
      <span
        class={['transcript-fill', { indeterminate: !job.progress }]}
        style:scale={job.progress ? `${job.progress / 100} 1` : null}
      ></span>
    </span>
    <IconButton
      variant="ghost"
      size="small"
      label={i18n.t('zobel.ai.cancel')}
      onclick={() => cancelTranscription(eventId)}
    >
      <XIcon />
    </IconButton>
  </div>
{:else if failure && engine !== 'off'}
  <div class="voice-transcript failed" role="status">
    <span class="transcript-status">{errorMessage(failure)}</span>
    <Button size="small" variant="ghost" onclick={start}>
      <ArrowClockwiseIcon aria-hidden="true" />
      {i18n.t('common.retry')}
    </Button>
  </div>
{:else if engine !== 'off'}
  <div class="voice-transcript">
    <button type="button" class="transcript-toggle transcribe" onclick={start}>
      <SubtitlesIcon aria-hidden="true" />
      <span>{i18n.t('zobel.ai.transcribe')}</span>
    </button>
  </div>
{/if}

<style>
  .voice-transcript {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-100) var(--space-200);

    /* Set in under the player, which it belongs to. */
    margin-inline-start: var(--space-300);

    /* The message already leaves a gap above; the button's own height adds enough. */
    margin-top: calc(-1 * var(--space-100));
    max-width: calc(100% - var(--space-300));
    text-align: start;
  }

  /* Always under the player, whatever "Caption position" does to the caption: "Above" turns
     the column round, "Inline" puts things in a row. */
  :global(.caption-above) > .voice-transcript {
    order: -1;
  }

  :global(.caption-inline) > .voice-transcript {
    flex-basis: 100%;
    order: 1;
  }

  /* Your own messages on the right: under the player there, set in from that side. */
  :global(.message.layout-bubble.own.align-own) .voice-transcript {
    align-self: flex-end;
    margin-inline: 0 var(--space-300);
  }

  .voice-transcript.working {
    box-sizing: border-box;
    inline-size: 20rem;
  }

  /* The transcript is a card with a bar, like the quote of a reply, so it reads as part of the
     voice message rather than as a text of its own. */
  .voice-transcript.card {
    align-self: flex-start;
    background: var(
      --zobel-transcript-background,
      color-mix(in srgb, currentcolor 8%, transparent)
    );
    border-inline-start: 3px solid var(--primary-main);
    border-radius: calc(var(--zobel-bubble-radius, var(--radius)) * 0.6);
    box-sizing: border-box;
    padding: var(--space-050) var(--space-300) var(--space-050) var(--space-200);
    row-gap: 0;
  }

  :global(.message.layout-bubble.own.align-own) .voice-transcript.card {
    align-self: flex-end;
  }

  .transcript-toggle {
    align-items: center;
    background: none;
    border: 0;
    border-radius: var(--radius-pill, 999px);
    color: var(--surface-var-on-container);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-100);
    margin-inline-start: calc(-1 * var(--space-100));
    min-height: var(--control-height-small);
    padding: 0 var(--space-100);
  }

  .transcript-toggle:focus-visible {
    outline: 2px solid var(--primary-main);
  }

  @media (hover: hover) {
    .transcript-toggle:hover {
      background: var(--surface-container-high, color-mix(in srgb, currentcolor 12%, transparent));
      color: var(--surface-on-container, inherit);
    }
  }

  .card .transcript-toggle {
    color: color-mix(in srgb, currentcolor 78%, transparent);
  }

  .transcribe {
    color: var(--primary-main);
  }

  .voice-transcript :global(.transcript-caret) {
    rotate: -90deg;
  }

  .voice-transcript :global(.transcript-caret.open) {
    rotate: 0deg;
  }

  .transcript-text {
    flex-basis: 100%;
    line-height: var(--line-height-body);
    margin: 0;
    overflow-wrap: anywhere;
    padding-block-end: var(--space-100);
    unicode-bidi: plaintext;
    user-select: text;
    white-space: pre-wrap;
  }

  .transcript-status {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    font-variant-numeric: tabular-nums;
  }

  .failed .transcript-status {
    color: var(--danger-main, var(--surface-var-on-container));
  }

  .transcript-bar {
    background: var(--primary-container);
    block-size: 4px;
    border-radius: 2px;
    flex: 1;
    min-inline-size: 3rem;
    overflow: hidden;
  }

  .transcript-fill {
    background: var(--primary-main);
    block-size: 100%;
    display: block;
    transform-origin: left center;
  }

  .transcript-fill.indeterminate {
    inline-size: 30%;
  }

  @media (prefers-reduced-motion: no-preference) {
    .voice-transcript :global(.transcript-caret) {
      transition: rotate 180ms var(--zobel-spring-surface, ease-out);
    }

    .transcript-fill {
      transition: scale 200ms linear;
    }

    .transcript-fill.indeterminate {
      animation: transcript-wait 1.4s ease-in-out infinite;
    }
  }

  @keyframes transcript-wait {
    from {
      translate: -100% 0;
    }

    to {
      translate: 340% 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .transcript-fill.indeterminate {
      animation: none;
      inline-size: 100%;
      opacity: 0.4;
    }
  }
</style>
