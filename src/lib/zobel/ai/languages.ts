import { currentLocale } from '#lib/i18n.js';

/** The languages offered besides "detect"; all of them Whisper and the large APIs know. */
export const LANGUAGES = [
  'de',
  'en',
  'fr',
  'es',
  'it',
  'nl',
  'pl',
  'pt',
  'tr',
  'ru',
  'uk',
  'sv',
  'da',
  'no',
  'fi',
  'cs',
  'hu',
  'ro',
  'el',
  'ar',
  'he',
  'hi',
  'zh',
  'ja',
  'ko',
] as const;

/** "Deutsch" for `de` in German, "German" in English; the tag itself when unknown. */
export function languageName(tag: string): string {
  try {
    const names = new Intl.DisplayNames([currentLocale()], { type: 'language' });
    const name = names.of(tag);
    return name ? name.charAt(0).toLocaleUpperCase(currentLocale()) + name.slice(1) : tag;
  } catch {
    return tag;
  }
}
