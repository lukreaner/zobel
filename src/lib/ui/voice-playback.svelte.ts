import { clamp } from '#lib/clamp.js';
import { VOICE_SPEEDS } from '#lib/settings/definitions.js';
import {
  isExplicitPreference,
  isLockedPreference,
  preferences,
  setPreference,
} from '#lib/settings/preferences.svelte.js';
import { readText, writeText } from '#lib/platform/local-json.js';

const LEGACY_SPEED = readText('sable.voice.speed');
const VOLUME_KEY = 'sable.voice.volume';

function currentSpeed() {
  // Keep the device's previous choice until the account has an explicit speed.
  if (LEGACY_SPEED && !isExplicitPreference('voiceSpeed') && !isLockedPreference('voiceSpeed')) {
    return VOICE_SPEEDS.find((speed) => speed === LEGACY_SPEED) ?? preferences.voiceSpeed;
  }
  return preferences.voiceSpeed;
}

function readVolume(): number {
  const raw = readText(VOLUME_KEY);
  const stored = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(stored) ? clamp(stored, 0, 1) : 1;
}

let volume = $state(readVolume());

export const voicePlayback = {
  get speed() {
    return Number(currentSpeed());
  },
  get volume() {
    return volume;
  },
  cycleSpeed(): void {
    const index = VOICE_SPEEDS.indexOf(currentSpeed());
    setPreference('voiceSpeed', VOICE_SPEEDS[(index + 1) % VOICE_SPEEDS.length]);
  },
  setVolume(next: number): void {
    volume = clamp(next, 0, 1);
    writeText(VOLUME_KEY, String(volume));
  },
};
