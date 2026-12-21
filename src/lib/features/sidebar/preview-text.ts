import type { LatestEventView } from '#src/generated/protocol';
import { i18n } from '#lib/i18n.js';

const PREVIEW_LABELS = {
  image: 'nav.previewImage',
  video: 'nav.previewVideo',
  audio: 'nav.previewAudio',
  voice: 'nav.previewVoice',
  file: 'nav.previewFile',
  sticker: 'nav.previewSticker',
  location: 'nav.previewLocation',
  poll: 'nav.previewPoll',
} as const;

/** What a chat's newest event says in a line: its text, or what kind of thing it is. */
export function previewText(event: LatestEventView): string {
  if (event.kind === 'text') return event.body;
  const label = i18n.t(PREVIEW_LABELS[event.kind]);
  return event.body ? i18n.t('nav.previewCaption', { label, caption: event.body }) : label;
}
