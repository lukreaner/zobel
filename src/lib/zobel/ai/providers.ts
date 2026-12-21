/**
 * Speech to text through a provider's API. The voice message's own file is sent as it is
 * (Ogg Opus from most Matrix clients): every provider here takes it, and it is a tenth of
 * the size of decoded audio. All of them answer browsers (CORS), so the request goes
 * straight from the app to the provider, with the user's key, and nowhere else.
 */
import { bytesToBase64, TranscriptionError } from './errors.js';

export { TranscriptionError } from './errors.js';

export type ProviderId = 'openai' | 'mistral' | 'groq' | 'gemini' | 'custom';

export type Provider = {
  name: string;
  /** Model names offered as suggestions; any other can be typed. */
  models: readonly string[];
  defaultModel: string;
  /** Models that write text, for translating; the first is the one used by default. */
  textModels: readonly string[];
  /** Where to make a key. */
  keyUrl?: string;
  /** OpenAI-compatible base URL; `custom` takes the user's. */
  baseUrl?: string;
  kind: 'openai' | 'gemini';
};

export const PROVIDERS: Record<ProviderId, Provider> = {
  openai: {
    name: 'OpenAI',
    models: ['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'gpt-transcribe', 'whisper-1'],
    defaultModel: 'gpt-4o-mini-transcribe',
    textModels: ['gpt-4o-mini', 'gpt-4o'],
    keyUrl: 'https://platform.openai.com/api-keys',
    baseUrl: 'https://api.openai.com/v1',
    kind: 'openai',
  },
  mistral: {
    name: 'Mistral (Voxtral)',
    models: ['voxtral-mini-latest'],
    defaultModel: 'voxtral-mini-latest',
    textModels: ['mistral-small-latest', 'mistral-large-latest'],
    keyUrl: 'https://console.mistral.ai/api-keys',
    baseUrl: 'https://api.mistral.ai/v1',
    kind: 'openai',
  },
  gemini: {
    name: 'Google Gemini',
    models: ['gemini-3.5-transcribe', 'gemini-3-flash-preview', 'gemini-2.5-flash'],
    defaultModel: 'gemini-3.5-transcribe',
    textModels: ['gemini-2.5-flash', 'gemini-3-flash-preview'],
    keyUrl: 'https://aistudio.google.com/apikey',
    kind: 'gemini',
  },
  groq: {
    name: 'Groq',
    models: ['whisper-large-v3-turbo', 'whisper-large-v3'],
    defaultModel: 'whisper-large-v3-turbo',
    textModels: ['llama-3.3-70b-versatile', 'openai/gpt-oss-20b'],
    keyUrl: 'https://console.groq.com/keys',
    baseUrl: 'https://api.groq.com/openai/v1',
    kind: 'openai',
  },
  custom: {
    name: 'OpenAI-compatible',
    models: [],
    defaultModel: 'whisper-1',
    textModels: [],
    kind: 'openai',
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];

export type ApiRequest = {
  provider: ProviderId;
  key: string;
  model: string;
  /** For `custom`. */
  baseUrl: string;
  /** ISO 639-1, or none to let the provider detect it. */
  language: string | null;
  audio: Uint8Array<ArrayBuffer>;
  mime: string;
  signal?: AbortSignal;
};

const EXTENSIONS: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/opus': 'ogg',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

/** Providers tell formats apart by the file name's extension. */
export function audioFileName(mime: string): string {
  const base = mime.split(';')[0]?.trim().toLowerCase() ?? '';
  return `voice.${EXTENSIONS[base] ?? 'ogg'}`;
}

export function normalizedBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function failure(response: Response): Promise<TranscriptionError> {
  let detail = '';
  try {
    const body: unknown = await response.json();
    const error = (body as { error?: unknown }).error;
    if (typeof error === 'string') detail = error;
    else if (typeof error === 'object' && error !== null) {
      const message = (error as { message?: unknown }).message;
      if (typeof message === 'string') detail = message;
    } else {
      const message = (body as { message?: unknown }).message;
      if (typeof message === 'string') detail = message;
    }
  } catch {
    // Not JSON: the status says enough.
  }
  const code =
    response.status === 401 || response.status === 403
      ? 'api_key'
      : response.status === 429
        ? 'quota'
        : response.status === 404
          ? 'api_model'
          : 'api';
  return new TranscriptionError(code, `${String(response.status)} ${detail}`.trim());
}

/** Sends a request, with what goes wrong as a code the interface explains. */
export async function send(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new TranscriptionError('cancelled');
    }
    throw new TranscriptionError('network', String(error));
  }
  if (!response.ok) throw await failure(response);
  return response;
}

/** The address of an OpenAI-compatible provider. */
export function openAiBase({
  provider,
  baseUrl,
}: Pick<ApiRequest, 'provider' | 'baseUrl'>): string {
  const base = normalizedBaseUrl(
    provider === 'custom' ? baseUrl : (PROVIDERS[provider].baseUrl ?? '')
  );
  if (!/^https?:\/\//.test(base)) throw new TranscriptionError('api_url');
  return base;
}

async function viaOpenAi(request: ApiRequest): Promise<string> {
  const base = openAiBase(request);
  const form = new FormData();
  form.append(
    'file',
    new Blob([request.audio], { type: request.mime }),
    audioFileName(request.mime)
  );
  form.append('model', request.model);
  form.append('response_format', 'json');
  if (request.language) form.append('language', request.language);
  const headers: Record<string, string> = {};
  if (request.key) headers.Authorization = `Bearer ${request.key}`;
  const response = await send(`${base}/audio/transcriptions`, {
    method: 'POST',
    headers,
    body: form,
    signal: request.signal,
  });
  const body = (await response.json()) as { text?: unknown };
  if (typeof body.text !== 'string') throw new TranscriptionError('api', 'no text in the answer');
  return body.text.trim();
}

const GEMINI_PROMPT =
  'Transcribe this voice message word for word in the language it is spoken in. ' +
  'Answer with the transcript only, without quotes, notes or timestamps.';

/** What Gemini answers: a dedicated transcription model fills `audioTranscription`, others `text`. */
export function geminiText(body: unknown): string {
  const candidates = (body as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return '';
  const parts = (candidates[0] as { content?: { parts?: unknown } } | undefined)?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part: unknown) => {
      const record = part as { text?: unknown; audioTranscription?: { text?: unknown } };
      if (typeof record.audioTranscription?.text === 'string')
        return record.audioTranscription.text;
      return typeof record.text === 'string' ? record.text : '';
    })
    .join(' ')
    .trim();
}

async function viaGemini(request: ApiRequest): Promise<string> {
  const dedicated = request.model.includes('transcribe');
  const audio = {
    inlineData: { mimeType: request.mime.split(';')[0], data: bytesToBase64(request.audio) },
  };
  const body = dedicated
    ? {
        contents: [{ parts: [audio] }],
        ...(request.language
          ? {
              generationConfig: { audioTranscriptionConfig: { languageCodes: [request.language] } },
            }
          : {}),
      }
    : { contents: [{ parts: [{ text: GEMINI_PROMPT }, audio] }] };
  const response = await send(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': request.key },
      body: JSON.stringify(body),
      signal: request.signal,
    }
  );
  return geminiText(await response.json());
}

export async function transcribeWithApi(request: ApiRequest): Promise<string> {
  if (!request.key && request.provider !== 'custom') throw new TranscriptionError('api_key');
  return PROVIDERS[request.provider].kind === 'gemini' ? viaGemini(request) : viaOpenAi(request);
}
