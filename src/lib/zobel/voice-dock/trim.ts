import encoderUrl from 'opus-recorder/dist/encoderWorker.min.js?url';
import { markVoiceRecording } from '#lib/core/attachment-info.js';
import { downsampleWaveform } from '#lib/ui/voice-waveform.js';

const RATE = 48_000;
const FRAME = RATE / 50;
// opus-recorder sets pre-skip to 80 ms in OpusHead, even for an offline encode.
// Feed silence first so playback starts at the cut, and allow for codec lookahead.
const PRE_SKIP = 3840;
const LOOKAHEAD = 312;

export async function decodeRecording(file: File): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(1, 1, RATE);
  const buffer = await context.decodeAudioData(await file.arrayBuffer());
  if (!buffer.length) throw new Error('Empty recording');
  return buffer;
}

export function clipLevels(samples: Float32Array, buckets = 90) {
  const peaks: number[] = [];
  const step = Math.max(1, Math.ceil(samples.length / (buckets * 12)));
  for (let i = 0; i < samples.length; i += step) {
    let peak = 0;
    for (let j = i; j < Math.min(samples.length, i + step); j++)
      peak = Math.max(peak, Math.abs(samples[j]));
    peaks.push(peak);
  }
  return downsampleWaveform(peaks, buckets);
}

/** Send only the selected samples to the same local Ogg Opus encoder as the recorder. */
export async function trimRecording(
  buffer: AudioBuffer,
  start: number,
  end: number,
  signal: AbortSignal
): Promise<File> {
  if (
    signal.aborted ||
    buffer.sampleRate !== RATE ||
    !(start >= 0 && end <= buffer.duration && start < end)
  ) {
    throw new Error('Invalid selection');
  }
  const frames = buffer
    .getChannelData(0)
    .subarray(Math.round(start * RATE), Math.round(end * RATE));
  if (!frames.length) throw new Error('Empty selection');
  const padded = new Float32Array(PRE_SKIP + Math.ceil(frames.length / FRAME) * FRAME);
  padded.set(frames, PRE_SKIP - LOOKAHEAD);
  const worker = new Worker(encoderUrl);
  const parts: BlobPart[] = [];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let abort = () => {};
  try {
    await new Promise<void>((resolve, reject) => {
      abort = () => {
        reject(new Error('Audio encoding interrupted'));
      };
      signal.addEventListener('abort', abort, { once: true });
      timeout = setTimeout(abort, 60_000);
      worker.onerror = abort;
      worker.onmessage = ({
        data,
      }: MessageEvent<{ message: string; page: Uint8Array<ArrayBuffer> }>) => {
        if (data.message === 'ready') {
          worker.postMessage({ command: 'getHeaderPages' });
          worker.postMessage({ command: 'encode', buffers: [padded] }, [padded.buffer]);
          worker.postMessage({ command: 'done' });
        } else if (data.message === 'page') {
          parts.push(data.page);
        } else if (data.message === 'done') {
          if (parts.length < 3) abort();
          else resolve();
        }
      };
      worker.postMessage({
        command: 'init',
        numberOfChannels: 1,
        originalSampleRate: RATE,
        encoderSampleRate: RATE,
        encoderApplication: 2048,
        encoderBitRate: 32_000,
      });
    });
    const file = new File(parts, `voice-message-${String(Date.now())}.ogg`, { type: 'audio/ogg' });
    markVoiceRecording(file, clipLevels(frames, 40), Math.round((frames.length / RATE) * 1000));
    return file;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}
