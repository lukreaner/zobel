import { i18n } from '#lib/i18n.js';
import type en from '../locales/en.json';
export type Label = keyof typeof en.zobel.organizer;
export function say(key: Label, options?: Record<string, unknown>) {
  return i18n.t('zobel.organizer.' + key, options);
}
