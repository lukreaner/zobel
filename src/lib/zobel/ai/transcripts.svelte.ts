/**
 * Transcripts of voice messages: making them with the chosen engine, and keeping them on
 * this device so a message is only ever transcribed once. Keyed by event ID.
 */
import { SvelteMap } from 'svelte/reactivity';

import { currentLocale } from '#lib/i18n.js';
import { loadMediaUrl, type MediaFetcher } from '#lib/ui/media-url.js';

import { validCues, type Cue } from './cues.js';
import { decodeToPcm16 } from './audio.js';
import { TranscriptionError } from './errors.js';
import {
  cancelSystem,
  cancelWhisper,
  transcribeWithSystem,
  transcribeWithWhisper,
  type NativeTranscript,
} from './native.js';
import { PROVIDERS, transcribeWithApi } from './providers.js';
import { activeEngine, aiSettings, type Engine } from './settings.svelte.js';

export type Transcript = {
  text: string;
  /** What the engine heard, when it says. */
  language: string | null;
  engine: Exclude<Engine, 'off'>;
  at: number;
  collapsed?: boolean;
  cues?: Cue[];
};

export type Voice = {
  eventId: string;
  source: string;
  mime: string | null;
};

const STORAGE_KEY = 'zobel.ai.transcripts';
/** A few hundred kilobytes of text at most. */
export const MAX_TRANSCRIPTS = 500;

function isTranscript(value: unknown): value is Transcript {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.text === 'string' &&
    (record.cues === undefined || validCues(record.cues, record.text)) &&
    typeof record.at === 'number' &&
    typeof record.engine === 'string'
  );
}

export function parseTranscripts(text: string | null): [string, Transcript][] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is [string, Transcript] =>
        Array.isArray(entry) && typeof entry[0] === 'string' && isTranscript(entry[1])
    );
  } catch {
    return [];
  }
}

function load(key: string): [string, Transcript][] {
  try {
    return parseTranscripts(localStorage.getItem(key));
  } catch {
    return [];
  }
}

let storageKey = STORAGE_KEY;
const legacy = new SvelteMap(load(STORAGE_KEY));
const transcripts = new SvelteMap<string, Transcript>();
let changed: (() => void) | undefined;
let clearedAt = 0;
export const SYNC_LIMITS_KB = [10, 20, 40, 100, 250, 500] as const;
export type SyncLimit = (typeof SYNC_LIMITS_KB)[number];
export const DEFAULT_SYNC_LIMIT: SyncLimit = 40;

export function isSyncLimit(value: unknown): value is SyncLimit {
  return SYNC_LIMITS_KB.some((limit) => limit === value);
}

let pendingLimit = false;
export const transcriptSync = $state<{
  limitKb: SyncLimit;
  enabled: boolean;
  status: 'idle' | 'locked' | 'error' | 'busy' | 'limited' | 'uploadError';
}>({ limitKb: DEFAULT_SYNC_LIMIT, enabled: false, status: 'idle' });

export function useTranscriptAccount(userId: string | null): void {
  const key = userId ? STORAGE_KEY + ':' + userId : STORAGE_KEY;
  if (key === storageKey) return;
  for (const job of jobs.values()) job.cancel();
  jobs.clear();
  failures.clear();
  automatic.clear();
  changed = undefined;
  storageKey = key;
  transcripts.clear();
  transcriptSync.enabled = false;
  transcriptSync.limitKb = DEFAULT_SYNC_LIMIT;
  pendingLimit = false;
  transcriptSync.status = 'idle';
  clearedAt = 0;
  if (!userId) return;
  try {
    clearedAt = Number(localStorage.getItem(key + ':cleared')) || 0;
    transcriptSync.enabled = localStorage.getItem(key + ':sync') === 'true';
    const limit = Number(localStorage.getItem(key + ':limit'));
    if (isSyncLimit(limit)) {
      transcriptSync.limitKb = limit;
      pendingLimit = localStorage.getItem(key + ':pendingLimit') === 'true';
    }
  } catch {
    // No persistent storage.
  }
  for (const [id, entry] of load(key)) if (entry.at > clearedAt) transcripts.set(id, entry);
}

export function enableTranscriptSync(enabled: boolean): void {
  transcriptSync.enabled = enabled;
  try {
    localStorage.setItem(storageKey + ':sync', String(enabled));
  } catch {
    // This session only.
  }
}

function storeLimit(limit: SyncLimit, pending: boolean): void {
  if (transcriptSync.limitKb === limit && pendingLimit === pending) return;
  transcriptSync.limitKb = limit;
  pendingLimit = pending;
  try {
    localStorage.setItem(storageKey + ':limit', String(limit));
    localStorage.setItem(storageKey + ':pendingLimit', String(pending));
  } catch {
    // This session only.
  }
}

export function setTranscriptSyncLimit(limit: number): void {
  if (!isSyncLimit(limit) || transcriptSync.limitKb === limit) return;
  storeLimit(limit, true);
  changed?.();
}

// Only an explicit local change takes precedence over the shared account setting.
export function adoptTranscriptSyncLimit(limit: SyncLimit): void {
  if (!pendingLimit) storeLimit(limit, false);
}

export function confirmTranscriptSyncLimit(limit: SyncLimit): void {
  if (transcriptSync.limitKb === limit) storeLimit(limit, false);
}

export function watchTranscripts(update: () => void): () => void {
  changed = update;
  return () => {
    if (changed === update) changed = undefined;
  };
}

// The old cache had no owner. Only adopt entries for events seen in this account.
export function claimLegacyTranscript(id: string): void {
  if (storageKey === STORAGE_KEY) return;
  const old = legacy.get(id);
  if (!old) return;
  if (!transcripts.has(id) && old.at > clearedAt) rememberTranscript(id, old);
  legacy.delete(id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...legacy]));
  } catch {
    // Keep serving the account cache in memory.
  }
}

export function localTranscripts() {
  return { entries: [...transcripts.entries()], clearedAt };
}

export function mergeTranscripts(entries: [string, Transcript][], since: number): void {
  let dirty = false;
  if (since > clearedAt) {
    clearedAt = since;
    for (const [id, value] of transcripts) if (value.at <= since) transcripts.delete(id);
    dirty = true;
  }
  for (const [id, value] of entries) {
    const local = transcripts.get(id);
    if (
      value.at <= clearedAt ||
      (local &&
        (local.at > value.at ||
          (local.at === value.at &&
            (local.text > value.text ||
              (local.text === value.text && (local.cues || !value.cues))))))
    )
      continue;
    transcripts.set(id, { ...value, collapsed: local?.collapsed });
    dirty = true;
  }
  if (dirty) save();
}

function save(): void {
  const entries = [...transcripts.entries()].sort(([, a], [, b]) => b.at - a.at);
  for (const [eventId] of entries.slice(MAX_TRANSCRIPTS)) transcripts.delete(eventId);
  try {
    localStorage.setItem(storageKey + ':cleared', String(clearedAt));
    localStorage.setItem(storageKey, JSON.stringify(entries.slice(0, MAX_TRANSCRIPTS)));
  } catch (error) {
    console.error('[zobel ai] the transcripts could not be saved', error);
  }
}

export function transcriptOf(eventId: string): Transcript | undefined {
  return transcripts.get(eventId);
}

export function rememberTranscript(eventId: string, transcript: Transcript): void {
  transcripts.set(eventId, transcript);
  save();
  changed?.();
}

export function setCollapsed(eventId: string, collapsed: boolean): void {
  const transcript = transcripts.get(eventId);
  if (!transcript) return;
  transcripts.set(eventId, { ...transcript, collapsed });
  save();
}

export function forgetTranscript(eventId: string): void {
  transcripts.delete(eventId);
  save();
}

export function forgetAllTranscripts(): void {
  transcripts.clear();
  if (transcriptSync.enabled) clearedAt = Date.now();
  save();
  changed?.();
}

export function transcriptCount(): number {
  return transcripts.size;
}

type Job = {
  /** Percent, or null while waiting or when the engine does not say. */
  progress: number | null;
  started: boolean;
  cancel: () => void;
};

const jobs = new SvelteMap<string, Job>();
const failures = new SvelteMap<string, TranscriptionError>();

/** Whether any voice message is being transcribed right now. */
export function transcribing(): boolean {
  return jobs.size > 0;
}

export function jobOf(eventId: string): Job | undefined {
  return jobs.get(eventId);
}

export function failureOf(eventId: string): TranscriptionError | undefined {
  return failures.get(eventId);
}

/** One at a time: two Whisper runs would only fight over the same cores and memory. */
let queue: Promise<unknown> = Promise.resolve();

/** Use only local Whisper for dictation. Dictations have no event ID and never enter the cache. */
export function dictate(file: Blob, signal: AbortSignal): Promise<string> {
  const model = aiSettings.whisperModel;
  const locale = language();
  const task = queue.then(async () => {
    stopIfCancelled(signal);
    const pcm = await decodeToPcm16(new Uint8Array(await file.arrayBuffer()));
    stopIfCancelled(signal);
    const cancel = () => {
      void cancelWhisper().catch(() => undefined);
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const result = await transcribeWithWhisper(model, locale, pcm, () => {});
      stopIfCancelled(signal);
      return result.text.trim();
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  });
  queue = task.catch(() => undefined);
  return task;
}

function language(): string | null {
  return aiSettings.language === 'auto' ? null : aiSettings.language;
}

async function audioOf(fetcher: MediaFetcher, voice: Voice): Promise<Uint8Array<ArrayBuffer>> {
  let url: string;
  try {
    url = await loadMediaUrl(fetcher, voice.source, 0, 0, voice.mime);
  } catch (error) {
    throw new TranscriptionError('media', String(error));
  }
  const response = await fetch(url);
  return new Uint8Array(await response.arrayBuffer());
}

/** A function, so the check after each await is not narrowed away. */
function stopIfCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new TranscriptionError('cancelled');
}

async function run(
  fetcher: MediaFetcher,
  voice: Voice,
  engine: Exclude<Engine, 'off'>,
  job: Job,
  signal: AbortSignal
): Promise<NativeTranscript> {
  const audio = await audioOf(fetcher, voice);
  stopIfCancelled(signal);
  if (engine === 'api') {
    const provider = aiSettings.provider;
    const text = await transcribeWithApi({
      provider,
      key: aiSettings.keys[provider]?.trim() ?? '',
      model: aiSettings.models[provider]?.trim() || PROVIDERS[provider].defaultModel,
      baseUrl: aiSettings.baseUrl,
      language: language(),
      audio,
      mime: voice.mime ?? 'audio/ogg',
      signal,
    });
    return { text };
  }
  const pcm = await decodeToPcm16(audio);
  stopIfCancelled(signal);
  if (engine === 'whisper') {
    return transcribeWithWhisper(aiSettings.whisperModel, language(), pcm, (percent) => {
      if (!signal.aborted) jobs.set(voice.eventId, { ...job, started: true, progress: percent });
    });
  }
  return transcribeWithSystem(language() ?? currentLocale(), pcm);
}

/** Transcribes a voice message with the engine chosen in the settings. */
export function transcribe(fetcher: MediaFetcher, voice: Voice): Promise<void> {
  const engine = activeEngine();
  if (engine === 'off' || jobs.has(voice.eventId)) return Promise.resolve();
  failures.delete(voice.eventId);
  const controller = new AbortController();
  const job: Job = {
    progress: null,
    started: false,
    cancel: () => {
      controller.abort();
      if (!jobs.get(voice.eventId)?.started) return;
      if (engine === 'whisper') void cancelWhisper().catch(() => undefined);
      if (engine === 'system') void cancelSystem().catch(() => undefined);
    },
  };
  jobs.set(voice.eventId, job);
  const task = queue.then(async () => {
    if (controller.signal.aborted) throw new TranscriptionError('cancelled');
    jobs.set(voice.eventId, { ...job, started: true });
    const result = await run(fetcher, voice, engine, job, controller.signal);
    stopIfCancelled(controller.signal);
    rememberTranscript(voice.eventId, {
      text: result.text.trim(),
      ...(validCues(result.cues, result.text.trim()) ? { cues: result.cues } : {}),
      language: result.language ?? null,
      engine,
      at: Date.now(),
    });
  });
  queue = task.catch(() => undefined);
  return task
    .catch((error: unknown) => {
      const failure =
        error instanceof TranscriptionError
          ? error
          : new TranscriptionError('internal', String(error));
      if (!controller.signal.aborted && failure.code !== 'cancelled') {
        console.error('[zobel ai] transcription failed', failure.code, failure.message);
        failures.set(voice.eventId, failure);
      }
    })
    .finally(() => {
      if (jobs.get(voice.eventId)?.cancel === job.cancel) jobs.delete(voice.eventId);
    });
}

export function cancelTranscription(eventId: string): void {
  jobs.get(eventId)?.cancel();
}

/** The voice messages "Transcribe automatically" has already started in this session. */
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a record, nothing draws from it
const automatic = new Set<string>();

/**
 * Whether "Transcribe automatically" may start this voice message: only the first time it is
 * drawn in a session, so cancelling it or a failure is not undone by the next scroll past it.
 */
export function claimAutomatic(eventId: string): boolean {
  if (automatic.has(eventId)) return false;
  automatic.add(eventId);
  return true;
}
