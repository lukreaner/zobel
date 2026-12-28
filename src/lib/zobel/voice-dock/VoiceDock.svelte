<!--
  The voice message that plays on after its chat was left, made like Sable's bar of a running
  call (`ActiveCallBar.svelte`): at the foot of the list of chats ("bar"), and on a phone also
  floating under the header of another chat ("float"). Play and pause, how far it is, the speed,
  a tap on the name to go back to its chat, and a cross that stops it.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import SkipForwardIcon from 'phosphor-svelte/lib/SkipForwardIcon';
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon';
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon';
  import WaveformIcon from 'phosphor-svelte/lib/WaveformIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';
  import { fly } from 'svelte/transition';

  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { i18n } from '#lib/i18n.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import { findRoomByPathId, useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { AppLayout } from '#lib/ui/app-layout.svelte.js';
  import { formatClockDuration } from '#lib/ui/clock-duration.js';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import Pill from '#lib/ui/primitives/Pill.svelte';
  import { voicePlayback } from '#lib/ui/voice-playback.svelte.js';

  import { toBody } from '../portal.js';
  import { followVoicePlayer, voiceDock } from './voice-player.svelte.js';

  let { variant }: { variant: 'bar' | 'float' } = $props();

  if (untrack(() => variant === 'float')) {
    followVoicePlayer();
    // The persistent dock is keyed by account revision in the app layout.
    onDestroy(() => voiceDock.stop());
  }

  const roomList = useRoomList();
  const appLayout = new AppLayout();

  let track = $derived(voiceDock.track);
  let state = $derived(voiceDock.state);
  let room = $derived(
    track?.roomPathId ? findRoomByPathId(roomList.rooms, track.roomPathId) : undefined
  );
  let inItsChat = $derived(track !== null && page.params.roomId === track.roomPathId);
  let phone = $derived(!appLayout.current);
  let chatOpen = $derived(page.params.roomId !== undefined && !appLayout.drawerCovers(page.state));
  /** Something started and not yet played to its end. */
  let active = $derived(track !== null && state !== null && !state.ended);
  let shown = $derived(
    active &&
      (variant === 'bar'
        ? // The list of chats: whenever a chat other than its own is open, and on a phone always.
          phone || !inItsChat
        : // Floating: on a phone, in another chat.
          phone && chatOpen && !inItsChat)
  );
  let progress = $derived(
    state && state.duration ? Math.min(1, state.currentTime / state.duration) : 0
  );

  function back(): void {
    if (!room) return;
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath() resolves the route itself
    void goto(roomSectionPath(roomList.rooms, room.room_id));
  }
</script>

{#if shown && state}
  <section
    class={['zobel-voice-dock', variant, { playing: state.playing, queued: voiceDock.queued }]}
    aria-label={i18n.t('zobel.voiceDock.label')}
    transition:fly={{ y: variant === 'float' ? -12 : 12, duration: 180 }}
    {@attach variant === 'float' ? toBody : undefined}
  >
    <IconButton
      variant="ghost"
      size="small"
      class="zobel-voice-dock-play"
      label={state.playing
        ? i18n.t('timeline.pauseVoiceMessage')
        : i18n.t('timeline.playVoiceMessage')}
      onclick={voiceDock.toggle}
    >
      {#if state.playing}<PauseIcon weight="fill" />{:else}<PlayIcon weight="fill" />{/if}
    </IconButton>
    <button class="zobel-voice-dock-room" type="button" onclick={back} disabled={!room}>
      <span class="zobel-voice-dock-status">
        <WaveformIcon weight="bold" />
        {voiceDock.queued
          ? i18n.t('zobel.speechTools.queued', { count: voiceDock.queued })
          : i18n.t('zobel.voiceDock.title')}
        <span class="zobel-voice-dock-time">
          {formatClockDuration(Math.round(state.currentTime))}
          {#if state.duration}/ {formatClockDuration(Math.round(state.duration))}{/if}
        </span>
      </span>
      <span class="zobel-voice-dock-name">{room?.name ?? track?.name ?? ''}</span>
      <span class="zobel-voice-dock-progress" aria-hidden="true">
        <span style:scale={`${String(progress)} 1`}></span>
      </span>
    </button>
    {#if voiceDock.queued}
      <IconButton
        size="small"
        variant="ghost"
        label={i18n.t('zobel.speechTools.skip')}
        onclick={() => void voiceDock.advance()}
      >
        <SkipForwardIcon />
      </IconButton>
    {/if}
    <Pill
      class="zobel-voice-dock-speed"
      aria-label={i18n.t('timeline.voiceMessageSpeed', { speed: voicePlayback.speed })}
      onclick={voicePlayback.cycleSpeed}
    >
      {voicePlayback.speed}×
    </Pill>
    <IconButton
      variant="ghost"
      size="small"
      class="zobel-voice-dock-stop"
      label={i18n.t('zobel.voiceDock.stop')}
      onclick={voiceDock.stop}
    >
      <XIcon />
    </IconButton>
  </section>
{/if}

<style>
  .zobel-voice-dock {
    --ghost-hover: var(--surface-container-hover);
    --ghost-active: var(--surface-container-active);
    --zobel-voice-dock-tone: var(--primary-main);

    align-items: center;
    background: var(--surface-container);
    box-sizing: border-box;
    color: var(--surface-on-container);
    display: grid;
    gap: var(--space-100);
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    padding: var(--space-100);
  }

  .zobel-voice-dock.queued {
    grid-template-columns: auto minmax(0, 1fr) repeat(3, auto);
  }

  /* As Sable's call bar: a band above the bottom bar, at the foot of the list. */
  .zobel-voice-dock.bar {
    border-inline-end: var(--border-width) solid var(--surface-container-line);
    border-top: var(--border-width) solid var(--surface-container-line);
  }

  /* In another chat on a phone: a card under the header. */
  .zobel-voice-dock.float {
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-pill, 999px);
    box-shadow: var(--shadow-float);
    inset-block-start: calc(var(--header-height) + var(--safe-top, 0px) + var(--space-200));
    inset-inline: var(--space-300);
    padding-inline: var(--space-200);
    position: fixed;
    z-index: 20;
  }

  :global(html:is([data-zobel-glass='bars'], [data-zobel-glass='all'])) .zobel-voice-dock.float {
    backdrop-filter: var(--zobel-glass-filter);
    background: color-mix(
      in srgb,
      var(--surface-container) calc(var(--zobel-glass-menu-tint) * 1%),
      transparent
    );
    border-color: transparent;
    box-shadow: var(--zobel-glass-rim), var(--zobel-glass-lift);
  }

  .zobel-voice-dock-room {
    background: transparent;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    cursor: pointer;
    display: grid;
    font: inherit;
    gap: var(--space-050);
    min-width: 0;
    padding: var(--space-050) var(--space-100);
    text-align: start;
  }

  .zobel-voice-dock-room:hover,
  .zobel-voice-dock-room:focus-visible {
    background: var(--ghost-hover);
  }

  .zobel-voice-dock-status {
    align-items: center;
    color: var(--zobel-voice-dock-tone);
    display: flex;
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-bold);
    gap: var(--space-100);
  }

  .zobel-voice-dock-status :global(svg) {
    flex: none;
    height: var(--icon-size-small);
    width: var(--icon-size-small);
  }

  .zobel-voice-dock-time {
    color: var(--surface-var-on-container);
    font-variant-numeric: tabular-nums;
    font-weight: normal;
    margin-inline-start: auto;
  }

  .zobel-voice-dock-name {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .zobel-voice-dock-progress {
    background: var(--primary-container);
    block-size: 3px;
    border-radius: 2px;
    overflow: hidden;
  }

  .zobel-voice-dock-progress > span {
    background: var(--zobel-voice-dock-tone);
    block-size: 100%;
    display: block;
    transform-origin: left center;
  }

  :global([dir='rtl']) .zobel-voice-dock-progress > span {
    transform-origin: right center;
  }
</style>
