/**
 * Translations of messages: made once at the reader's wish, kept on the device per account, and,
 * where the reader switches it on, synced sealed to their other devices, so that a message is
 * translated once for all of them.
 */
import { SvelteMap } from 'svelte/reactivity';

import { isRecord } from '#lib/guards.js';
import { currentLocale } from '#lib/i18n.js';
import { readJson, writeJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';

import { sealing } from '../../sealing.svelte.js';
import { TranscriptionError } from '../errors.js';
import { PROVIDERS } from '../providers.js';
import { aiSettings } from '../settings.svelte.js';
import { translateWithApi } from './api.js';
import { guessLanguages } from './device/detect-language.js';

export interface Translation {
  text: string;
  /** The language it was translated into. */
  to: string;
  /** The one it was taken to be in, where the device had to know. */
  from?: string;
  at: number;
  /** A mark of the text it was made from: an edited message is translated anew. */
  of: string;
  collapsed?: boolean;
}

export const TRANSLATIONS_ACCOUNT_DATA_TYPE = 'io.github.lukreaner.zobel.translations';
const STORAGE_KEY = 'zobel.ai.translations';
const DOCUMENT_VERSION = 1;
const MAX_KEPT = 500;
/** The newest that fit go to the account: servers limit the size of an event. */
const SYNC_BYTES = 40_000;

export function parseTranslations(value: unknown): [string, Translation][] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is [string, Translation] =>
      Array.isArray(entry) &&
      typeof entry[0] === 'string' &&
      isRecord(entry[1]) &&
      typeof entry[1].text === 'string' &&
      typeof entry[1].to === 'string' &&
      typeof entry[1].of === 'string' &&
      Number.isSafeInteger(entry[1].at)
  );
}

const translations = new SvelteMap<string, Translation>();
interface Job {
  controller: AbortController;
}
const jobs = new SvelteMap<string, Job>();
const failures = new SvelteMap<string, TranscriptionError>();
/** Messages whose language the device has no model for yet. */
export interface Needed {
  from: string;
  keys: string[];
  /** In bytes; null while not known. */
  size: number | null;
}
const needed = new SvelteMap<string, Needed>();
let account = $state<string | null>(null);
let clearedAt = $state(0);
export const translationSync = $state({ enabled: false });

const key = (name = ''): string => `${STORAGE_KEY}:${account ?? ''}${name}`;

function save(): void {
  if (account === null) return;
  const newest = [...translations].sort(([, a], [, b]) => b.at - a.at);
  for (const [id] of newest.slice(MAX_KEPT)) translations.delete(id);
  writeJson(key(), newest.slice(0, MAX_KEPT), '[zobel ai] translations not stored');
  writeJson(key(':cleared'), clearedAt);
}

export function useTranslationAccount(userId: string | null): void {
  if (userId === account) return;
  for (const { controller } of jobs.values()) controller.abort();
  jobs.clear();
  failures.clear();
  needed.clear();
  translations.clear();
  account = userId;
  if (userId === null) return;
  clearedAt = readJson(key(':cleared'), (value) => Number(value) || 0, 0);
  translationSync.enabled = readJson(key(':sync'), (value) => value === true, false);
  for (const [id, entry] of readJson(key(), parseTranslations, [])) translations.set(id, entry);
}

export function enableTranslationSync(enabled: boolean): void {
  translationSync.enabled = enabled;
  writeJson(key(':sync'), enabled);
}

/** Short enough to keep with each translation, and different for a different text. */
export function markOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return `${text.length.toString(36)}.${(hash >>> 0).toString(36)}`;
}

export function targetLanguage(): string {
  const chosen = aiSettings.translateTo;
  return chosen === 'auto' ? currentLocale().split('-')[0] : chosen;
}

export function translates(): boolean {
  return aiSettings.translator !== 'off';
}

/** The translation of a message as it reads now. */
export function translationOf(eventId: string | null, text: string): Translation | undefined {
  const entry = eventId === null ? undefined : translations.get(eventId);
  return entry && entry.of === markOf(text) ? entry : undefined;
}

export function translating(eventId: string): boolean {
  return jobs.has(eventId);
}

export function translationFailure(eventId: string): TranscriptionError | undefined {
  return failures.get(eventId);
}

export function neededFor(eventId: string): Needed | undefined {
  return needed.get(eventId);
}

export function foldTranslation(eventId: string, collapsed: boolean): void {
  const entry = translations.get(eventId);
  if (!entry) return;
  translations.set(eventId, { ...entry, collapsed });
  save();
}

export function forgetTranslation(eventId: string): void {
  failures.delete(eventId);
  needed.delete(eventId);
  if (translations.delete(eventId)) save();
}

export function forgetTranslations(): void {
  translations.clear();
  clearedAt = Date.now();
  save();
}

export function translationCount(): number {
  return translations.size;
}

export function cancelTranslation(eventId: string): void {
  jobs.get(eventId)?.controller.abort();
}

async function viaApi(text: string, to: string, signal: AbortSignal): Promise<string> {
  const { provider } = aiSettings;
  return translateWithApi({
    provider,
    key: aiSettings.keys[provider]?.trim() ?? '',
    model: aiSettings.textModels[provider]?.trim() || (PROVIDERS[provider].textModels[0] ?? ''),
    baseUrl: aiSettings.baseUrl,
    text,
    to,
    signal,
  });
}

/** Translates on the device, or says which models it takes. */
async function viaDevice(text: string, from: string, to: string): Promise<string | Needed> {
  const [{ routeFor }, { missingFrom, sizeOf }] = await Promise.all([
    import('./device/models.js'),
    import('./device/languages.svelte.js'),
  ]);
  const route = routeFor(from, to);
  if (route.length === 0) return text;
  const keys = await missingFrom(route);
  if (keys.length > 0) {
    const size = await sizeOf(keys).catch((error: unknown) => {
      throw new TranscriptionError('network', String(error));
    });
    if (size === null) throw new TranscriptionError('language');
    return { from, keys, size };
  }
  const { translateOnDevice } = await import('./device/bergamot.js');
  return translateOnDevice(text, route);
}

/** `from` is the reader's word for the message's language, over the device's guess. */
export async function translateMessage(
  eventId: string,
  text: string,
  from?: string
): Promise<void> {
  if (!translates() || jobs.has(eventId) || text.trim() === '') return;
  const job: Job = { controller: new AbortController() };
  const { signal } = job.controller;
  const owner = account;
  failures.delete(eventId);
  needed.delete(eventId);
  jobs.set(eventId, job);
  const to = targetLanguage();
  const device = aiSettings.translator === 'device';
  const source = device ? (from ?? guessLanguages(text, to).at(0)) : undefined;
  try {
    if (device && source === undefined) throw new TranscriptionError('language');
    const result = await (source === undefined
      ? viaApi(text, to, signal)
      : viaDevice(text, source, to));
    if (signal.aborted || owner !== account) return;
    if (typeof result !== 'string') {
      needed.set(eventId, result);
      return;
    }
    translations.set(eventId, {
      text: result,
      to,
      ...(source ? { from: source } : {}),
      at: Date.now(),
      of: markOf(text),
    });
    save();
  } catch (error) {
    if (signal.aborted || owner !== account) return;
    failures.set(
      eventId,
      error instanceof TranscriptionError
        ? error
        : new TranscriptionError('internal', String(error))
    );
  } finally {
    if (jobs.get(eventId)?.controller === job.controller) jobs.delete(eventId);
  }
}

function shared(): [string, Translation][] {
  const encoder = new TextEncoder();
  let bytes = 0;
  return [...translations]
    .filter(([id, { at }]) => id.startsWith('$') && at > clearedAt)
    .sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : 1))
    .map(([id, { text, to, from, at, of }]): [string, Translation] => [
      id,
      { text, to, ...(from ? { from } : {}), at, of },
    ])
    .filter((entry) => {
      bytes += encoder.encode(JSON.stringify(entry)).length + 1;
      return bytes <= SYNC_BYTES;
    });
}

/** Carries translations to the reader's other devices, sealed, once they switched it on. */
export const translationsDocument: SyncedDocument = {
  eventType: TRANSLATIONS_ACCOUNT_DATA_TYPE,
  sealed: true,
  enabled: () => translationSync.enabled && sealing.possible,

  snapshot: () => ({ content: { v: DOCUMENT_VERSION, clearedAt, entries: shared() } }),

  /** Nothing is lost by adding: what is newer wins, and what was cleared stays away. */
  adopt(content) {
    if (!isRecord(content) || content.v !== DOCUMENT_VERSION) return translations.size === 0;
    if (typeof content.clearedAt === 'number' && content.clearedAt > clearedAt) {
      ({ clearedAt } = content as { clearedAt: number });
      for (const [id, { at }] of translations) if (at <= clearedAt) translations.delete(id);
    }
    for (const [id, entry] of parseTranslations(content.entries)) {
      const here = translations.get(id);
      if (entry.at <= clearedAt || (here && here.at >= entry.at)) continue;
      translations.set(id, { ...entry, collapsed: here?.collapsed });
    }
    save();
    return true;
  },
};
