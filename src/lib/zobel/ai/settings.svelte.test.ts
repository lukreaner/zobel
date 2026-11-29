// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock('@tauri-apps/plugin-os', () => ({ type: vi.fn() }));
import { isTauri } from '@tauri-apps/api/core';
import { type as osType } from '@tauri-apps/plugin-os';

import {
  activeEngine,
  aiSettings,
  DEFAULT_AI_SETTINGS,
  engineAvailable,
  parseAiSettings,
  reloadAiSettings,
  updateAiSettings,
} from './settings.svelte.js';

beforeEach(() => {
  localStorage.clear();
  reloadAiSettings();
  vi.mocked(isTauri).mockReturnValue(false);
});

test('nothing stored, or nonsense, gives the defaults', () => {
  expect(parseAiSettings(null)).toEqual(DEFAULT_AI_SETTINGS);
  expect(parseAiSettings('{not json')).toEqual(DEFAULT_AI_SETTINGS);
  expect(parseAiSettings('"text"')).toEqual(DEFAULT_AI_SETTINGS);
});

test('only valid values are kept', () => {
  const parsed = parseAiSettings(
    JSON.stringify({
      engine: 'telepathy',
      language: 'de',
      provider: 'acme',
      keys: { openai: 'sk-1', acme: 'x', mistral: 3 },
      models: { gemini: 'gemini-3.5-transcribe' },
    })
  );
  expect(parsed.engine).toBe('off');
  expect(parsed.language).toBe('de');
  expect(parsed.provider).toBe('openai');
  expect(parsed.keys).toEqual({ openai: 'sk-1' });
  expect(parsed.models).toEqual({ gemini: 'gemini-3.5-transcribe' });
});

test('changes are stored on this device only, under their own key', () => {
  updateAiSettings({ engine: 'api', keys: { mistral: 'secret' } });
  expect(JSON.parse(localStorage.getItem('zobel.ai') ?? '{}')).toMatchObject({
    engine: 'api',
    keys: { mistral: 'secret' },
  });
  aiSettings.engine = 'off';
  reloadAiSettings();
  expect(aiSettings.engine).toBe('api');
});

test('the web offers only an API, the app also Whisper, Android also the system', () => {
  expect(['off', 'system', 'whisper', 'api'].map((e) => engineAvailable(e as never))).toEqual([
    true,
    false,
    false,
    true,
  ]);
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(osType).mockReturnValue('linux');
  expect(engineAvailable('whisper')).toBe(true);
  expect(engineAvailable('system')).toBe(false);
  vi.mocked(osType).mockReturnValue('android');
  expect(engineAvailable('system')).toBe(true);
});

test('an engine this app does not have counts as off', () => {
  updateAiSettings({ engine: 'whisper' });
  expect(activeEngine()).toBe('off');
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(osType).mockReturnValue('android');
  expect(activeEngine()).toBe('whisper');
});
