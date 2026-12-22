/**
 * Zobel's AI settings (Settings → AI). They stay on this device: an API key must never
 * reach Sable's settings sync, export or account data, and a downloaded Whisper model only
 * exists here anyway. See "AI" in docs/zobel.md.
 */
import { isTauri } from '@tauri-apps/api/core';

import { isAndroid } from '#lib/platform/os.js';

import { desktopWhisper } from './native.js';
import { PROVIDERS, type ProviderId } from './providers.js';

export const ENGINES = ['off', 'system', 'whisper', 'api'] as const;
export type Engine = (typeof ENGINES)[number];

export const AUTO_TRANSCRIBE = ['off', 'others', 'all'] as const;
/** Which voice messages are transcribed without a tap: none, other people's, or all. */
export type AutoTranscribe = (typeof AUTO_TRANSCRIBE)[number];

export const TRANSLATORS = ['off', 'device', 'api'] as const;
export type Translator = (typeof TRANSLATORS)[number];

export type AiSettings = {
  engine: Engine;
  dictation: boolean;
  autoTranscribe: AutoTranscribe;
  /** `auto`, or an ISO 639-1 code. */
  language: string;
  whisperModel: string;
  provider: ProviderId;
  /** One key per provider, so switching back and forth keeps them. */
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** For the OpenAI-compatible "custom" provider. */
  baseUrl: string;
  /** What translates messages: nothing, the device (translate/device), or the provider above. */
  translator: Translator;
  /** `auto` for the app's language, or an ISO 639-1 code. */
  translateTo: string;
  /** The provider's model that writes the translation. */
  textModels: Partial<Record<ProviderId, string>>;
};

const STORAGE_KEY = 'zobel.ai';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  engine: 'off',
  dictation: false,
  autoTranscribe: 'off',
  language: 'auto',
  whisperModel: 'base',
  provider: 'openai',
  keys: {},
  models: {},
  baseUrl: '',
  translator: 'off',
  translateTo: 'auto',
  textModels: {},
};

function isEngine(value: unknown): value is Engine {
  return typeof value === 'string' && (ENGINES as readonly string[]).includes(value);
}

function isProvider(value: unknown): value is ProviderId {
  return typeof value === 'string' && value in PROVIDERS;
}

function strings(value: unknown): Partial<Record<ProviderId, string>> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([provider, text]) => isProvider(provider) && typeof text === 'string'
    )
  );
}

/** Reads what was stored, keeping only what is still valid. */
export function parseAiSettings(text: string | null): AiSettings {
  if (!text) return { ...DEFAULT_AI_SETTINGS };
  let stored: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_AI_SETTINGS };
    stored = parsed as Record<string, unknown>;
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
  return {
    dictation: stored.dictation === true,
    engine: isEngine(stored.engine) ? stored.engine : DEFAULT_AI_SETTINGS.engine,
    autoTranscribe: (AUTO_TRANSCRIBE as readonly unknown[]).includes(stored.autoTranscribe)
      ? (stored.autoTranscribe as AutoTranscribe)
      : DEFAULT_AI_SETTINGS.autoTranscribe,
    language: typeof stored.language === 'string' ? stored.language : 'auto',
    whisperModel:
      typeof stored.whisperModel === 'string'
        ? stored.whisperModel
        : DEFAULT_AI_SETTINGS.whisperModel,
    provider: isProvider(stored.provider) ? stored.provider : DEFAULT_AI_SETTINGS.provider,
    keys: strings(stored.keys),
    models: strings(stored.models),
    baseUrl: typeof stored.baseUrl === 'string' ? stored.baseUrl : '',
    translator: (TRANSLATORS as readonly unknown[]).includes(stored.translator)
      ? (stored.translator as Translator)
      : 'off',
    translateTo: typeof stored.translateTo === 'string' ? stored.translateTo : 'auto',
    textModels: strings(stored.textModels),
  };
}

function load(): AiSettings {
  try {
    return parseAiSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export const aiSettings: AiSettings = $state(load());

export function updateAiSettings(patch: Partial<AiSettings>): void {
  Object.assign(aiSettings, patch);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(aiSettings)));
  } catch (error) {
    console.error('[zobel ai] the settings could not be saved', error);
  }
}

/** Test hook: forget what is in memory and read the storage again. */
export function reloadAiSettings(): void {
  Object.assign(aiSettings, load());
}

/**
 * Which ways to text this app can take. The system's recognizer is Android's (iOS is not
 * built by Zobel); Whisper needs the native app or the desktop app's module (`desktopWhisper`);
 * an API works everywhere.
 */
export function engineAvailable(engine: Engine): boolean {
  switch (engine) {
    case 'off':
    case 'api':
      return true;
    case 'whisper':
      return isTauri() || desktopWhisper();
    case 'system':
      return isTauri() && isAndroid();
  }
}

/** The engine in use, or `off` when the chosen one does not exist here. */
export function activeEngine(): Engine {
  return engineAvailable(aiSettings.engine) ? aiSettings.engine : 'off';
}

/** Whether a voice message is transcribed by itself, by "Transcribe automatically". */
export function transcribesByItself(own: boolean): boolean {
  if (activeEngine() === 'off') return false;
  return aiSettings.autoTranscribe === 'all' || (aiSettings.autoTranscribe === 'others' && !own);
}
