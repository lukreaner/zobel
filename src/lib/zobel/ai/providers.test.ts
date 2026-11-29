import { afterEach, expect, test, vi } from 'vitest';

import { TranscriptionError } from './errors.js';
import { audioFileName, geminiText, transcribeWithApi, type ApiRequest } from './providers.js';

const audio = new Uint8Array([1, 2, 3, 4]);

function request(overrides: Partial<ApiRequest>): ApiRequest {
  return {
    provider: 'openai',
    key: 'sk-test',
    model: 'gpt-4o-mini-transcribe',
    baseUrl: '',
    language: null,
    audio,
    mime: 'audio/ogg; codecs=opus',
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('the file name tells providers the format', () => {
  expect(audioFileName('audio/ogg; codecs=opus')).toBe('voice.ogg');
  expect(audioFileName('audio/mp4')).toBe('voice.m4a');
  expect(audioFileName('application/octet-stream')).toBe('voice.ogg');
});

test('OpenAI-compatible providers get the file, model and language as a form', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ text: ' Hallo Welt ' }));
  vi.stubGlobal('fetch', fetch);
  await expect(
    transcribeWithApi(
      request({ provider: 'mistral', model: 'voxtral-mini-latest', language: 'de' })
    )
  ).resolves.toBe('Hallo Welt');
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://api.mistral.ai/v1/audio/transcriptions');
  expect(init.headers).toEqual({ Authorization: 'Bearer sk-test' });
  const form = init.body as FormData;
  expect(form.get('model')).toBe('voxtral-mini-latest');
  expect(form.get('language')).toBe('de');
  expect((form.get('file') as File).name).toBe('voice.ogg');
});

test('a custom server takes its own address, without a key if it wants none', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ text: 'ok' }));
  vi.stubGlobal('fetch', fetch);
  await transcribeWithApi(
    request({ provider: 'custom', key: '', baseUrl: 'http://192.168.1.5:8080/v1/' })
  );
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('http://192.168.1.5:8080/v1/audio/transcriptions');
  expect(init.headers).toEqual({});
  await expect(
    transcribeWithApi(request({ provider: 'custom', baseUrl: '' }))
  ).rejects.toMatchObject({ code: 'api_url' });
});

test('a missing key fails before anything is sent', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(transcribeWithApi(request({ key: '' }))).rejects.toMatchObject({ code: 'api_key' });
  expect(fetch).not.toHaveBeenCalled();
});

test('answers become codes the interface explains', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: { message: 'Incorrect API key' } }, { status: 401 })
      )
  );
  await expect(transcribeWithApi(request({}))).rejects.toMatchObject({ code: 'api_key' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('busy', { status: 429 })));
  await expect(transcribeWithApi(request({}))).rejects.toMatchObject({ code: 'quota' });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(transcribeWithApi(request({}))).rejects.toMatchObject({ code: 'network' });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('stop', 'AbortError')));
  const error: unknown = await transcribeWithApi(request({})).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(TranscriptionError);
  expect((error as TranscriptionError).code).toBe('cancelled');
});

test("Gemini's transcription model gets the audio inline and a language hint", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        candidates: [{ content: { parts: [{ audioTranscription: { text: 'Servus' } }] } }],
      })
    );
  vi.stubGlobal('fetch', fetch);
  await expect(
    transcribeWithApi(
      request({ provider: 'gemini', model: 'gemini-3.5-transcribe', language: 'de' })
    )
  ).resolves.toBe('Servus');
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toBe(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent'
  );
  expect(init.headers).toMatchObject({ 'x-goog-api-key': 'sk-test' });
  expect(JSON.parse(init.body as string)).toEqual({
    contents: [{ parts: [{ inlineData: { mimeType: 'audio/ogg', data: 'AQIDBA==' } }] }],
    generationConfig: { audioTranscriptionConfig: { languageCodes: ['de'] } },
  });
});

test('other Gemini models are asked with a prompt and answer in text', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ candidates: [{ content: { parts: [{ text: 'Hallo' }] } }] })
    );
  vi.stubGlobal('fetch', fetch);
  await expect(
    transcribeWithApi(request({ provider: 'gemini', model: 'gemini-3-flash-preview' }))
  ).resolves.toBe('Hallo');
  const body = JSON.parse((fetch.mock.calls[0] as [string, RequestInit])[1].body as string) as {
    contents: [{ parts: { text?: string }[] }];
  };
  expect(body.contents[0].parts[0]?.text).toMatch(/Transcribe/);
  expect(geminiText({})).toBe('');
});
