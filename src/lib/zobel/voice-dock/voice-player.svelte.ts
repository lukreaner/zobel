/**
 * One player for voice messages for the whole app, so a voice message goes on playing when you
 * open another chat. Sable gives each voice message an `<audio>` of its own, which goes with
 * the chat; only the phone apps play through the system player (`native-audio.svelte.ts`),
 * which already outlives the chat. Here the desktop and the web get the same: one audio
 * element that is no part of any chat, with a copy of the message's bytes, so that it does not
 * depend on the chat's object URL either.
 *
 * `VoiceMessagePlayer.svelte` imports this in place of `nativeAudio` (the same shape) while
 * "Keep voice messages playing" is on (Settings → Media, `voiceKeepsPlaying`). The dock
 * (`VoiceDock.svelte`) shows what plays once its chat is left.
 */
import { untrack } from 'svelte';
import { invoke } from '@tauri-apps/api/core';

import { page } from '$app/state';

import { nativeAudio, playsNatively } from '#lib/platform/native-audio.svelte.js';
import type { NativeTrack, NativeTrackState } from '#lib/platform/native-audio.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { voicePlayback } from '#lib/ui/voice-playback.svelte.js';

import { i18n } from '#lib/i18n.js';
import { toasts } from '#lib/ui/toasts.svelte.js';
import { scanSilence, silenceTarget, type Pause } from './silence.js';
import { transcribing } from '../ai/transcripts.svelte.js';

export interface VoiceTrack extends NativeTrack {
  /** The chat it was started in, as the route names it: to go back to, and to tell it was left. */
  roomPathId: string | null;
}

interface Queued {
  track: VoiceTrack;
  release: () => void;
}

const MAX_QUEUE = 20;
let waiting = $state.raw<Queued[]>([]);
let current = $state<VoiceTrack | null>(null);
let generation = 0;
let advancing = false;

function removeQueued(url: string) {
  const entry = waiting.find((item) => item.track.url === url);
  if (!entry) return;
  waiting = waiting.filter((item) => item !== entry);
  entry.release();
}

function clearQueue() {
  const queue = waiting;
  waiting = [];
  for (const entry of queue) entry.release();
}

/** The next track keeps a hold on its URL even when its timeline has gone away. */
async function advance() {
  if (advancing || !waiting.length) return;
  advancing = true;
  try {
    let warned = false;
    while (waiting.length) {
      const [next, ...rest] = waiting;
      waiting = rest;
      try {
        await zobelVoice.toggle(next.track, voicePlayback.speed);
        return;
      } catch {
        if (current?.url !== next.track.url) return;
        if (!warned) toasts.error(i18n.t('zobel.speechTools.unavailable'));
        warned = true;
        if (!waiting.length) voiceDock.stop();
      } finally {
        next.release();
      }
    }
  } finally {
    advancing = false;
  }
}

/** Mount once in the persistent dock, including while its visual controls are hidden. */
export function followVoicePlayer() {
  let pauses = $state.raw<Pause[]>([]);
  let lastSkip: number | undefined;
  const url = $derived(current?.url);
  $effect(() => {
    const active = url;
    const rate = voicePlayback.speed;
    if (active) untrack(() => void zobelVoice.setRate(active, rate).catch(() => undefined));
  });
  $effect(() => {
    const active = url;
    pauses = [];
    lastSkip = undefined;
    if (!active || !preferences.voiceSkipSilence) return;
    const controller = new AbortController();
    void scanSilence(active, controller.signal).then((values) => {
      if (!controller.signal.aborted) pauses = values;
    });
    return () => {
      controller.abort();
    };
  });
  $effect(() => {
    const track = current;
    const state = voiceDock.state;
    if (!track || !state) return;
    if (state.ended && waiting.length) {
      untrack(() => void advance());
    } else if (state.playing && preferences.voiceSkipSilence) {
      const target = silenceTarget(pauses, state.currentTime);
      if (target !== undefined && target !== lastSkip) {
        untrack(() => void zobelVoice.seek(track, target).catch(() => undefined));
      }
      lastSkip = target;
    }
  });
}
let playing = $state(false);
let ended = $state(false);
let time = $state(0);
let duration = $state<number | null>(null);

/**
 * On a phone: the voice message last started, until it is paused. Android's speech recognition
 * can take the audio from the system player while it transcribes, which holds the player back
 * without pausing it and plays on once the recognition is done; the player then only reports
 * that it does not play. While a transcription runs, a message started counts as playing, so
 * its button pauses it instead of starting it a second time.
 */
let nativeWants = $state<string | null>(null);

let element: HTMLAudioElement | null = null;
let ownUrl: string | null = null;
let loading: Promise<void> | null = null;

/** Whether voice messages go through this player: on phones always, elsewhere by the setting. */
export function zobelPlaysNatively(): boolean {
  return playsNatively() || preferences.voiceKeepsPlaying;
}

function audio(): HTMLAudioElement {
  if (element) return element;
  const next = new Audio();
  next.preload = 'auto';
  next.addEventListener('play', () => {
    playing = true;
    ended = false;
  });
  next.addEventListener('pause', () => {
    playing = false;
  });
  next.addEventListener('ended', () => {
    playing = false;
    ended = true;
    time = 0;
  });
  next.addEventListener('timeupdate', () => {
    time = next.currentTime;
  });
  next.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(next.duration) && next.duration > 0) duration = next.duration;
  });
  element = next;
  // The volume slider of the voice messages (on the desktop) and of the dock.
  $effect.root(() => {
    $effect(() => {
      next.volume = voicePlayback.volume;
    });
  });
  return next;
}

function startedHere(track: NativeTrack & Partial<VoiceTrack>): VoiceTrack {
  return { roomPathId: page.params.roomId ?? null, ...track };
}

/** Loads the track's bytes into the app's player, unless it holds them already. */
async function load(track: NativeTrack): Promise<HTMLAudioElement | null> {
  const player = audio();
  if (current?.url === track.url && (ownUrl !== null || loading)) {
    const token = generation;
    await loading;
    return token === generation ? player : null;
  }
  const token = ++generation;
  player.pause();
  player.removeAttribute('src');
  player.load();
  if (ownUrl !== null) URL.revokeObjectURL(ownUrl);
  ownUrl = null;
  current = startedHere(track);
  playing = false;
  ended = false;
  time = 0;
  duration = null;
  loading = (async () => {
    const response = await fetch(track.url);
    if (!response.ok) throw new Error('Voice message unavailable');
    const blob = await response.blob();
    if (token !== generation) return;
    ownUrl = URL.createObjectURL(blob);
    player.src = ownUrl;
  })();
  try {
    await loading;
    return token === generation ? player : null;
  } finally {
    if (token === generation) loading = null;
  }
}

/** The system player's state, with a message held back by speech recognition as playing. */
function nativeState(url: string): NativeTrackState | null {
  const state = nativeAudio.of(url);
  if (!state) return null;
  const held = nativeWants === url && !state.playing && !state.ended && transcribing();
  return held ? { ...state, playing: true } : state;
}

/** Pauses the system player outright, whatever it last reported. */
async function pauseNative(): Promise<void> {
  nativeWants = null;
  await invoke('plugin:native-audio|pause');
}

/** The part of `nativeAudio` that `VoiceMessagePlayer` uses, for every platform. */
export const zobelVoice = {
  of(url: string): NativeTrackState | null {
    if (playsNatively()) return nativeState(url);
    if (current?.url !== url) return null;
    return { playing, ended, currentTime: time, duration };
  },
  async toggle(track: NativeTrack, rate = 1): Promise<void> {
    removeQueued(track.url);
    if (playsNatively()) {
      if (current?.url !== track.url) current = startedHere(track);
      const reported = nativeAudio.of(track.url);
      if (nativeState(track.url)?.playing && !reported?.playing) {
        await pauseNative();
        return;
      }
      nativeWants = reported?.playing ? null : track.url;
      await nativeAudio.toggle(track, rate);
      // A pending system-player request can finish after the account closed.
      if (voiceDock.track === null && nativeAudio.of(track.url)?.playing) await pauseNative();
      return;
    }
    if (current?.url === track.url && playing) {
      audio().pause();
      return;
    }
    const player = await load(track);
    if (!player || current?.url !== track.url) return;
    player.playbackRate = rate;
    await player.play();
  },
  async seek(track: NativeTrack, position: number): Promise<void> {
    removeQueued(track.url);
    if (playsNatively()) {
      if (current?.url !== track.url) current = startedHere(track);
      await nativeAudio.seek(track, position);
      return;
    }
    const player = await load(track);
    if (!player || current?.url !== track.url) return;
    player.currentTime = position;
    time = position;
  },
  async setRate(url: string, rate: number): Promise<void> {
    if (playsNatively()) {
      await nativeAudio.setRate(url, rate);
      return;
    }
    if (current?.url === url && element) element.playbackRate = rate;
  },
};

/** What the dock shows: the track, and how far it has played. */
export const voiceDock = {
  get queued() {
    return waiting.length;
  },
  position(url: string) {
    return waiting.findIndex((entry) => entry.track.url === url) + 1;
  },
  enqueue(track: NativeTrack, hold: () => () => void) {
    if (current?.url === track.url) return;
    if (waiting.some((entry) => entry.track.url === track.url)) {
      removeQueued(track.url);
      return;
    }
    if (waiting.length >= MAX_QUEUE) {
      toasts.info(i18n.t('zobel.speechTools.queueFull'));
      return;
    }
    waiting = [...waiting, { track: startedHere(track), release: hold() }];
  },
  clearQueue,
  advance,
  get track(): VoiceTrack | null {
    return current;
  },
  get state(): NativeTrackState | null {
    return current ? zobelVoice.of(current.url) : null;
  },
  toggle(): void {
    if (current) void zobelVoice.toggle(current, voicePlayback.speed);
  },
  seek(position: number): void {
    if (current) void zobelVoice.seek(current, position);
  },
  /** Stops and forgets the track, which closes the dock. */
  stop(): void {
    generation++;
    clearQueue();
    const track = current;
    if (track === null) return;
    if (playsNatively()) {
      if (nativeState(track.url)?.playing) void pauseNative().catch(() => undefined);
      nativeWants = null;
    } else if (element) {
      element.pause();
      element.currentTime = 0;
      element.removeAttribute('src');
      element.load();
      if (ownUrl !== null) URL.revokeObjectURL(ownUrl);
      ownUrl = null;
      loading = null;
    }
    current = null;
  },
  setVolume(volume: number): void {
    voicePlayback.setVolume(volume);
  },
};
