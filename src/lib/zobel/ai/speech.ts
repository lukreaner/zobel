import type { AudioMetadataView } from '#src/generated/protocol';

/**
 * Whether an audio message is likely speech worth a "Transcribe" button. Voice messages say
 * so, but bridges do not always: Signal's voice notes arrive through mautrix-signal as plain
 * audio files ("audio.aac"). So every audio message counts, except music, which carries a
 * title or an artist.
 */
export function mayBeSpeech(audio: {
  voice: boolean;
  metadata: AudioMetadataView | null;
}): boolean {
  if (audio.voice) return true;
  return !audio.metadata?.title && !audio.metadata?.artist;
}
