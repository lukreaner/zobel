/**
 * Turns a voice message into what on-device speech recognition takes: 16 kHz mono 16-bit
 * PCM. The web view decodes it (Ogg Opus, AAC, MP3 …) and resamples it in the same step,
 * since `decodeAudioData` returns audio at its context's rate.
 */
import { TranscriptionError } from './errors.js';

export { bytesToBase64 } from './errors.js';

export const SAMPLE_RATE = 16_000;

/** Mixes the channels down and converts to little-endian 16-bit samples. */
export function toPcm16(channels: readonly Float32Array[]): Uint8Array<ArrayBuffer> {
  const length = channels[0]?.length ?? 0;
  const pcm = new DataView(new ArrayBuffer(length * 2));
  for (let index = 0; index < length; index++) {
    let sum = 0;
    for (const channel of channels) sum += channel[index] ?? 0;
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    pcm.setInt16(index * 2, Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff), true);
  }
  return new Uint8Array(pcm.buffer);
}

export async function decodeToPcm16(
  bytes: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof OfflineAudioContext === 'undefined') throw new TranscriptionError('decode');
  // The context only lends its sample rate here; it renders nothing.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  let decoded: AudioBuffer;
  try {
    // decodeAudioData detaches the buffer it gets, so it gets a copy.
    decoded = await context.decodeAudioData(bytes.slice().buffer);
  } catch (error) {
    throw new TranscriptionError('decode', String(error));
  }
  if (decoded.length === 0) throw new TranscriptionError('decode', 'no audio');
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) =>
    decoded.getChannelData(index)
  );
  return toPcm16(channels);
}
