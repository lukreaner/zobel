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
import { invoke } from '@tauri-apps/api/core';

import { page } from '$app/state';

import { nativeAudio, playsNatively } from '#lib/platform/native-audio.svelte.js';
import type { NativeTrack, NativeTrackState } from '#lib/platform/native-audio.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { voicePlayback } from '#lib/ui/voice-playback.svelte.js';

import { transcribing } from '../ai/transcripts.svelte.js';

export interface VoiceTrack extends NativeTrack {
  /** The chat it was started in, as the route names it: to go back to, and to tell it was left. */
  roomPathId: string | null;
}

let current = $state<VoiceTrack | null>(null);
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

function startedHere(track: NativeTrack): VoiceTrack {
  return { ...track, roomPathId: page.params.roomId ?? null };
}

/** Loads the track's bytes into the app's player, unless it holds them already. */
async function load(track: NativeTrack): Promise<HTMLAudioElement> {
  const player = audio();
  if (current?.url === track.url && ownUrl !== null) {
    await loading;
    return player;
  }
  current = startedHere(track);
  playing = false;
  ended = false;
  time = 0;
  duration = null;
  loading = (async () => {
    const blob = await (await fetch(track.url)).blob();
    if (ownUrl !== null) URL.revokeObjectURL(ownUrl);
    ownUrl = URL.createObjectURL(blob);
    player.src = ownUrl;
  })();
  await loading;
  return player;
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
    if (playsNatively()) {
      if (current?.url !== track.url) current = startedHere(track);
      const reported = nativeAudio.of(track.url);
      if (nativeState(track.url)?.playing && !reported?.playing) {
        await pauseNative();
        return;
      }
      nativeWants = reported?.playing ? null : track.url;
      await nativeAudio.toggle(track, rate);
      return;
    }
    if (current?.url === track.url && playing) {
      audio().pause();
      return;
    }
    const player = await load(track);
    player.playbackRate = rate;
    await player.play();
  },
  async seek(track: NativeTrack, position: number): Promise<void> {
    if (playsNatively()) {
      if (current?.url !== track.url) current = startedHere(track);
      await nativeAudio.seek(track, position);
      return;
    }
    const player = await load(track);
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
    const track = current;
    if (track === null) return;
    if (playsNatively()) {
      if (nativeState(track.url)?.playing) void pauseNative();
    } else if (element) {
      element.pause();
      element.currentTime = 0;
    }
    current = null;
  },
  setVolume(volume: number): void {
    voicePlayback.setVolume(volume);
  },
};
