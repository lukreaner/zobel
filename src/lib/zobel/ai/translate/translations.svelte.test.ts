// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn(), Channel: class {} }));
vi.mock('@tauri-apps/plugin-os', () => ({ type: vi.fn() }));

import { sealing } from '../../sealing.svelte.js';
import { reloadAiSettings, updateAiSettings } from '../settings.svelte.js';
import {
  enableTranslationSync,
  forgetTranslations,
  translateMessage,
  translationFailure,
  translationOf,
  translationsDocument,
  useTranslationAccount,
} from './translations.svelte.js';

const answer = (content: string) => Response.json({ choices: [{ message: { content } }] });
const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  localStorage.clear();
  reloadAiSettings();
  useTranslationAccount(null);
  useTranslationAccount('@me:example.org');
  updateAiSettings({
    translator: 'api',
    provider: 'mistral',
    keys: { mistral: 'secret' },
    translateTo: 'de',
  });
  fetch.mockReset();
  vi.stubGlobal('fetch', fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a message is translated once and kept for its account', async () => {
  fetch.mockResolvedValue(answer(' Hallo zusammen '));
  await translateMessage('$one', 'Hello everyone');
  expect(translationOf('$one', 'Hello everyone')).toMatchObject({
    text: 'Hallo zusammen',
    to: 'de',
  });
  // Edited since: that was another text.
  expect(translationOf('$one', 'Hello nobody')).toBeUndefined();

  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://api.mistral.ai/v1/chat/completions');
  const body = JSON.parse(init.body as string) as { messages: { role: string; content: string }[] };
  expect(body.messages[0].content).toContain('into German');
  expect(body.messages[1]).toEqual({ role: 'user', content: 'Hello everyone' });

  useTranslationAccount('@other:example.org');
  expect(translationOf('$one', 'Hello everyone')).toBeUndefined();
  useTranslationAccount('@me:example.org');
  expect(translationOf('$one', 'Hello everyone')).toBeDefined();
});

test('what goes wrong is told, and nothing is sent while translating is off or without a key', async () => {
  fetch.mockResolvedValue(new Response('{}', { status: 401 }));
  await translateMessage('$one', 'Hello');
  expect(translationFailure('$one')?.code).toBe('api_key');
  fetch.mockClear();
  updateAiSettings({ keys: {} });
  await translateMessage('$two', 'Hello');
  expect(translationFailure('$two')?.code).toBe('api_key');
  updateAiSettings({ translator: 'off' });
  await translateMessage('$three', 'Hello');
  expect(fetch).not.toHaveBeenCalled();
});

test('they only sync once switched on, and only sealed', () => {
  expect(translationsDocument.enabled?.()).toBe(false);
  enableTranslationSync(true);
  sealing.possible = false;
  expect(translationsDocument.enabled?.()).toBe(false);
  sealing.possible = true;
  expect(translationsDocument.enabled?.()).toBe(true);
});

test('translations of two devices add up, and what was cleared stays away', async () => {
  fetch.mockResolvedValue(answer('Hallo'));
  await translateMessage('$here', 'Hello');
  const there = { text: 'Tschüss', to: 'de', at: 5, of: 'x' };
  const remote = (clearedAt: number) => ({ v: 1, clearedAt, entries: [['$there', there]] });
  translationsDocument.adopt(remote(0));
  const entries = () =>
    (translationsDocument.snapshot().content as { entries: [string][] }).entries.map(([id]) => id);
  expect(entries().sort()).toEqual(['$here', '$there']);
  forgetTranslations();
  translationsDocument.adopt(remote(0));
  expect(entries()).toEqual([]);
});
