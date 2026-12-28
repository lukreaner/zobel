<script lang="ts">
  import ListPlusIcon from 'phosphor-svelte/lib/ListPlusIcon';
  import SkipForwardIcon from 'phosphor-svelte/lib/SkipForwardIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon';
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon';
  import SpeakerHighIcon from 'phosphor-svelte/lib/SpeakerHighIcon';
  import SpeakerLowIcon from 'phosphor-svelte/lib/SpeakerLowIcon';
  import SpeakerXIcon from 'phosphor-svelte/lib/SpeakerXIcon';

  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { watchVisible } from '#lib/zobel/live-chats/media.js';
  import { liveQuality } from '#lib/zobel/live-chats/quality.svelte.js';
  import { i18n } from '#lib/i18n.js';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { playsNatively as sablePlaysNatively } from '#lib/platform/native-audio.svelte.js';
  // Zobel: one player for the whole app, so a voice message plays on in another chat.
  import {
    zobelPlaysNatively as playsNatively,
    zobelVoice as nativeAudio,
    voiceDock,
  } from '#lib/zobel/voice-dock/voice-player.svelte.js';
  import {
    scanSilence,
    silenceTarget,
    type Pause,
    type VoiceControls,
  } from '#lib/zobel/voice-dock/silence.js';
  import { formatClockDuration } from '#lib/ui/clock-duration.js';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import Pill from '#lib/ui/primitives/Pill.svelte';
  import { voicePlayback } from '#lib/ui/voice-playback.svelte.js';
  import { downsampleWaveform } from '#lib/ui/voice-waveform.js';

  const SCRUB_RESOLUTION = 1000;

  interface Props {
    url: string;
    body: string;
    durationMs: number | null;
    waveform: number[];
    onReady?: (controls: VoiceControls | undefined) => void;
    hold?: () => () => void;
  }

  let { url, body, durationMs, waveform, onReady, hold }: Props = $props();

  const native = playsNatively();
  let audio: HTMLAudioElement | undefined = $state();
  let webPlaying = $state(false);
  let webTime = $state(0);
  let measuredDuration = $state<number | null>(null);
  let nativeState = $derived(native ? nativeAudio.of(url) : null);
  let playing = $derived(native ? (nativeState?.playing ?? false) : webPlaying);
  let currentTime = $derived(
    native ? (nativeState && !nativeState.ended ? nativeState.currentTime : 0) : webTime
  );
  let track = $derived({ url, name: body });

  let duration = $derived(
    nativeState?.duration ?? measuredDuration ?? (durationMs !== null ? durationMs / 1000 : 0)
  );
  let progress = $derived(duration > 0 ? Math.min(1, currentTime / duration) : 0);
  let bars = $derived(downsampleWaveform(waveform));
  let visible = $state(false);
  function watchPlayback(element: HTMLElement) {
    const stop = watchVisible(element, (state) => {
      visible = state;
    });
    return () => {
      stop();
      visible = false;
    };
  }
  const pulsing = $derived(
    playing && waveform.length > 0 && preferences.voicePulse && liveQuality() >= 2
  );
  // Keep the original time resolution on longer recordings. Compute the
  // normalisation once, only for a voice message that starts playing.
  const peak = $derived(waveform.reduce((maximum, sample) => Math.max(maximum, sample), 0));
  const amplitude = $derived.by(() => {
    if (!pulsing || !visible || !peak) return;
    const index = Math.min(waveform.length - 1, Math.floor(progress * waveform.length));
    return Math.max(0, waveform[index] / peak);
  });
  let activeBars = $derived(Math.round(progress * bars.length));

  const queuedPosition = $derived(voiceDock.position(url));
  let pauses = $state.raw<Pause[]>([]);
  let scanned = $state('');
  $effect(() => {
    if (native || !preferences.voiceSkipSilence || !webPlaying || scanned === url) return;
    const controller = new AbortController();
    const source = url;
    void scanSilence(source, controller.signal).then((values) => {
      if (!controller.signal.aborted) {
        pauses = values;
        scanned = source;
      }
    });
    return () => controller.abort();
  });

  async function playAt(seconds: number) {
    const target = duration > 0 ? Math.min(seconds, Math.max(0, duration - 0.1)) : seconds;
    if (native) {
      const item = track;
      await nativeAudio.seek(item, target);
      if (voiceDock.track?.url === item.url && !nativeAudio.of(item.url)?.playing) {
        await nativeAudio.toggle(item, voicePlayback.speed);
      }
    } else if (audio) {
      audio.currentTime = target;
      await audio.play();
    }
  }

  $effect(() => {
    const callback = onReady;
    if (!callback) return;
    void url;
    callback({
      get duration() {
        return duration;
      },
      playAt,
    });
    return () => callback(undefined);
  });

  function unavailable() {
    toasts.error(i18n.t('zobel.speechTools.unavailable'));
  }

  function toggle(): void {
    if (native) {
      void nativeAudio.toggle(track, voicePlayback.speed).catch(unavailable);
      return;
    }
    if (!audio) return;
    if (playing) audio.pause();
    else void audio.play().catch(unavailable);
  }

  function seek(event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const next = (Number(input.value) / SCRUB_RESOLUTION) * duration;
    if (native) {
      void nativeAudio.seek(track, next).catch(unavailable);
      return;
    }
    if (!audio) return;
    audio.currentTime = next;
    webTime = next;
  }

  function setVolume(event: Event): void {
    const input = event.currentTarget;
    if (input instanceof HTMLInputElement) voicePlayback.setVolume(Number(input.value));
  }

  $effect(() => {
    if (!audio) return;
    audio.playbackRate = voicePlayback.speed;
    audio.volume = voicePlayback.volume;
  });

  function formatTime(seconds: number): string {
    return formatClockDuration(Math.max(0, Math.round(seconds)));
  }
</script>

<div
  class={['voice-message-player', { pulsing: amplitude !== undefined }]}
  {@attach pulsing ? watchPlayback : undefined}
  style:--pulse={amplitude === undefined
    ? undefined
    : String(amplitude * (liveQuality() === 3 ? 0.8 : 0.5))}
>
  <IconButton
    variant="ghost"
    size="small"
    class="voice-play"
    label={playing ? i18n.t('timeline.pauseVoiceMessage') : i18n.t('timeline.playVoiceMessage')}
    onclick={toggle}
  >
    {#if playing}
      <PauseIcon weight="fill" />
    {:else}
      <PlayIcon weight="fill" />
    {/if}
  </IconButton>
  <div class="voice-track">
    <div class="voice-waveform" aria-hidden="true">
      {#each bars as level, index (index)}
        <span
          class={['voice-bar', { played: index < activeBars }]}
          style:height={`${String(Math.max(0.12, level) * 100)}%`}
        ></span>
      {/each}
    </div>
    <input
      class="voice-scrub"
      type="range"
      min="0"
      max={SCRUB_RESOLUTION}
      value={Math.round(progress * SCRUB_RESOLUTION)}
      oninput={seek}
      aria-label={i18n.t('timeline.voiceMessagePosition')}
      aria-valuetext={`${formatTime(currentTime)} / ${formatTime(duration)}`}
    />
  </div>
  <span class="voice-time">{formatTime(currentTime)}</span>
  <Pill
    class="voice-speed"
    aria-label={i18n.t('timeline.voiceMessageSpeed', { speed: voicePlayback.speed })}
    onclick={voicePlayback.cycleSpeed}
  >
    {voicePlayback.speed}×
  </Pill>
  {#if native && hold && voiceDock.track && voiceDock.track.url !== url && !voiceDock.state?.ended}
    {const retain = $derived(hold)}
    <IconButton
      size="small"
      variant="ghost"
      label={queuedPosition
        ? i18n.t('zobel.speechTools.remove', { position: queuedPosition })
        : i18n.t('zobel.speechTools.queue')}
      aria-pressed={queuedPosition > 0}
      onclick={() => voiceDock.enqueue(track, retain)}
    >
      {#if queuedPosition}{queuedPosition}{:else}<ListPlusIcon />{/if}
    </IconButton>
  {:else if native && nativeState && voiceDock.queued}
    <IconButton
      size="small"
      variant="ghost"
      label={i18n.t('zobel.speechTools.skip')}
      onclick={() => void voiceDock.advance()}
    >
      <SkipForwardIcon />
    </IconButton>
    <IconButton
      size="small"
      variant="ghost"
      label={i18n.t('zobel.speechTools.clear')}
      onclick={voiceDock.clearQueue}
    >
      {voiceDock.queued}<XIcon />
    </IconButton>
  {/if}
  {#if !sablePlaysNatively()}
    <label class="voice-volume">
      {#if voicePlayback.volume === 0}
        <SpeakerXIcon />
      {:else if voicePlayback.volume < 0.5}
        <SpeakerLowIcon />
      {:else}
        <SpeakerHighIcon />
      {/if}
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={voicePlayback.volume}
        oninput={setVolume}
        aria-label={i18n.t('timeline.voiceMessageVolume')}
      />
    </label>
  {/if}
  {#if !native}
    <audio
      bind:this={audio}
      src={url}
      preload="metadata"
      onplay={() => {
        webPlaying = true;
      }}
      onpause={() => {
        webPlaying = false;
      }}
      onended={() => {
        webPlaying = false;
        webTime = 0;
      }}
      ontimeupdate={() => {
        if (!audio) return;
        webTime = audio.currentTime;
        if (webPlaying && scanned === url && preferences.voiceSkipSilence) {
          const target = silenceTarget(pauses, webTime);
          if (target !== undefined) audio.currentTime = target;
        }
      }}
      onloadedmetadata={() => {
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          measuredDuration = audio.duration;
        }
      }}
    >
      {body}
    </audio>
  {/if}
</div>

<style>
  .voice-message-player.pulsing {
    position: relative;
  }

  .voice-message-player.pulsing::after {
    border: 2px solid currentcolor;
    border-radius: 2rem;
    content: '';
    inset: -4px;
    opacity: var(--pulse);
    pointer-events: none;
    position: absolute;
    scale: 1 calc(1 + var(--pulse) * 0.12);
  }

  @media (prefers-reduced-motion: no-preference) {
    .voice-message-player.pulsing::after {
      transition:
        opacity 120ms ease-out,
        scale 120ms ease-out;
    }
  }

  .voice-message-player {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    margin-top: var(--space-100);
    min-height: var(--control-height-medium);
    width: 100%;
  }

  .voice-track {
    flex: 1;
    min-width: 4rem;
    position: relative;
  }

  .voice-waveform {
    align-items: flex-end;
    display: flex;
    gap: var(--space-050);
    height: 1.75rem;
  }

  .voice-bar {
    background: var(--surface-var-on-container);
    border-radius: var(--radius-pill);
    flex: 1;
    min-height: 2px;
  }

  .voice-bar.played {
    background: var(--primary-main);
  }

  .voice-scrub {
    accent-color: var(--primary-main);
    display: block;
    margin: 0;
    width: 100%;
  }

  .voice-message-player :global(.voice-speed) {
    font-variant-numeric: tabular-nums;
    min-width: 2.75rem;
  }

  .voice-volume {
    align-items: center;
    color: var(--surface-var-on-container);
    display: flex;
    flex: none;
    gap: var(--space-100);
  }

  .voice-volume input {
    accent-color: var(--primary-main);
    margin: 0;
    min-height: var(--control-height-small);
    width: 4rem;
  }

  @media (pointer: coarse), (width <= 600px) {
    .voice-volume {
      display: none;
    }
  }

  .voice-time {
    color: var(--surface-var-on-container);
    flex: none;
    font-size: var(--font-size-small);
    font-variant-numeric: tabular-nums;
  }
</style>
