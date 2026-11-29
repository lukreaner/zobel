import { i18n } from '#lib/i18n.js';

import type { TranscriptionError } from './errors.js';

const KNOWN = new Set([
  'api',
  'api_key',
  'api_model',
  'api_url',
  'bad_audio',
  'busy',
  'corrupt',
  'decode',
  'download',
  'language',
  'media',
  'network',
  'not_downloaded',
  'permission',
  'quota',
  'recognizer',
  'timeout',
  'unsupported',
  'android_version',
]);

/** A sentence for the user; the provider's own words follow where they help. */
export function errorMessage(error: TranscriptionError): string {
  const code = KNOWN.has(error.code) ? error.code : 'other';
  const text = i18n.t(`zobel.ai.errors.${code}`);
  return code === 'api' || code === 'other' ? `${text} (${error.message})` : text;
}
