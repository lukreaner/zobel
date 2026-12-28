<script lang="ts">
  import QuotesIcon from 'phosphor-svelte/lib/QuotesIcon';
  import { i18n } from '#lib/i18n.js';
  import { copyText } from '#lib/platform/clipboard.js';
  import { formatClockDuration } from '#lib/ui/clock-duration.js';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { voiceSummary } from '../recap/summary.js';
  import type { VoiceControls } from '../voice-dock/silence.js';
  import { passages, type Cue } from './cues.js';

  let {
    text,
    cues,
    durationMs,
    controls,
    onQuote,
  }: {
    text: string;
    cues?: Cue[];
    durationMs?: number | null;
    controls?: VoiceControls;
    onQuote?: (text: string) => boolean;
  } = $props();

  let brief = $state(false);
  const duration = $derived((controls?.duration || 0) * 1000 || durationMs || 0);
  const parts = $derived(passages(text, cues, duration));
  const picks = $derived(brief ? voiceSummary(parts.map((part) => part.text)) : null);
  const estimated = $derived(parts.some((part) => part.estimated));
  const canEstimate = $derived(!!controls && duration > 0);

  function play(ms: number) {
    void controls
      ?.playAt(ms / 1000)
      .catch(() => toasts.error(i18n.t('zobel.speechTools.unavailable')));
  }

  function quote(body: string, time: string) {
    const line = (time ? '[' + time + '] ' : '') + '“' + body + '” ';
    if (onQuote) {
      if (!onQuote(line)) toasts.error(i18n.t('errors.actionFailed'));
      return;
    }
    void copyText(line)
      .then(() => toasts.info(i18n.t('common.copied')))
      .catch(() => toasts.error(i18n.t('errors.actionFailed')));
  }
</script>

{#if parts.length > 2 || (estimated && canEstimate)}
  <div class="tools">
    {#if parts.length > 2}
      <button type="button" aria-pressed={brief} onclick={() => (brief = !brief)}>
        {i18n.t(brief ? 'zobel.speechTools.all' : 'zobel.speechTools.brief')}
      </button>
    {/if}
    {#if estimated && canEstimate}<span>≈ {i18n.t('zobel.speechTools.estimate')}</span>{/if}
  </div>
{/if}
{#each parts as part, index (index)}
  {#if !picks?.size || picks.has(index)}
    {const canSeek = $derived(!!controls && (!part.estimated || canEstimate))}
    {const time = $derived(
      (part.estimated ? '≈' : '') + formatClockDuration(Math.floor(part.ms / 1000))
    )}
    <div class="passage">
      {#if canSeek}
        <button
          type="button"
          class="listen"
          aria-label={i18n.t('zobel.speechTools.jump', { time }) + ' · ' + part.text}
          onclick={() => play(part.ms)}
        >
          <span class="time">{time}</span>
          <bdi>{part.text}</bdi>
        </button>
      {:else}
        <bdi>{part.text}</bdi>
      {/if}
      <button
        type="button"
        class="quote"
        aria-label={canSeek
          ? i18n.t(onQuote ? 'zobel.speechTools.quote' : 'zobel.speechTools.copyQuote', { time })
          : i18n.t(onQuote ? 'zobel.speechTools.quoteText' : 'zobel.speechTools.copyText')}
        onclick={() => quote(part.text, canSeek ? time : '')}
      >
        <QuotesIcon size={16} aria-hidden="true" />
      </button>
    </div>
  {/if}
{/each}

<style>
  .tools,
  .passage {
    align-items: baseline;
    display: flex;
    gap: var(--space-150);
    justify-content: space-between;
  }

  .tools {
    flex-wrap: wrap;
    font-size: var(--font-size-small);
  }

  button {
    background: transparent;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    cursor: pointer;
    font: inherit;
    min-block-size: var(--control-height-small);
    padding: var(--space-100);
    text-align: start;
  }

  button:hover,
  button:focus-visible {
    background: color-mix(in srgb, currentcolor 10%, transparent);
  }

  .listen {
    flex: 1;
    overflow-wrap: anywhere;
    user-select: text;
  }

  .tools button,
  .time {
    font-size: var(--font-size-small);
    font-variant-numeric: tabular-nums;
    font-weight: var(--font-weight-bold);
    text-decoration: underline;
    text-underline-offset: 0.18em;
  }

  .time {
    margin-inline-end: var(--space-100);
  }

  .quote {
    align-self: flex-start;
    flex: none;
    inline-size: var(--control-height-small);
    text-align: center;
  }
</style>
