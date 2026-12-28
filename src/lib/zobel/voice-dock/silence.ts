import { decodeToPcm16, SAMPLE_RATE } from '../ai/audio.js';

export interface VoiceControls {
  readonly duration: number;
  playAt: (seconds: number) => Promise<void>;
}

export type Pause = { from: number; to: number };

/**
 * Check 20 ms frames rather than trusting the (often very coarse) waveform sent
 * with the message. Keep the edges of pauses so we do not cut off consonants.
 */
export function silentPauses(pcm: Uint8Array): Pause[] {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const frames = Math.floor(view.byteLength / ((SAMPLE_RATE * 2) / 50));
  const result: Pause[] = [];
  let start = 0;
  let speech = false;
  for (let frame = 0; frame <= frames; frame++) {
    if (frame < frames) {
      let energy = 0;
      const offset = (frame * SAMPLE_RATE) / 50;
      for (let sample = 0; sample < SAMPLE_RATE / 50; sample++) {
        const value = view.getInt16((offset + sample) * 2, true);
        energy += value * value;
      }
      // About -49 dBFS. Prefer keeping quiet speech over aggressive removal.
      if (energy < (SAMPLE_RATE / 50) * 116 ** 2) continue;
      speech = true;
    }
    if (frame - start >= 40) result.push({ from: start / 50 + 0.13, to: frame / 50 - 0.18 });
    start = frame + 1;
  }
  return speech ? result : [];
}

export async function scanSilence(url: string, signal: AbortSignal): Promise<Pause[]> {
  try {
    const blob = await (await fetch(url, { signal })).blob();
    if (blob.size > 12 * 1024 * 1024) return [];
    signal.throwIfAborted();
    const pcm = await decodeToPcm16(new Uint8Array(await blob.arrayBuffer()));
    return signal.aborted ? [] : silentPauses(pcm);
  } catch {
    // Native devices may play formats the webview cannot decode.
    return [];
  }
}

export function silenceTarget(pauses: readonly Pause[], at: number): number | undefined {
  return pauses.find(({ from, to }) => at >= from && at < to - 0.08)?.to;
}
