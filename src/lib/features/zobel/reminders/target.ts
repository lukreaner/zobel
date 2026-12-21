import type { TimelineItemView } from '#src/generated/protocol';
import { i18n } from '#lib/i18n.js';
import { senderDisplayName } from '#lib/personas/persona.js';
import { transcriptOf } from '#lib/zobel/ai/transcripts.svelte.js';
import type { ReminderTarget } from '#lib/zobel/reminders/sheet.svelte.js';

/** What a message says: its text, a caption, what was heard in it, or the name of its file. */
export function messageText(item: TimelineItemView): string {
  const { content } = item;
  const heard = item.event_id ? transcriptOf(item.event_id)?.text : undefined;
  if (heard) return heard;
  if ('caption' in content && content.caption) return content.caption;
  if ('body' in content && typeof content.body === 'string') return content.body;
  if ('filename' in content) return content.filename;
  return '';
}

export function reminderTarget(
  item: TimelineItemView,
  roomId: string,
  eventId: string
): ReminderTarget {
  return {
    id: eventId,
    roomId,
    eventId,
    text: messageText(item),
    name: item.is_own ? i18n.t('zobel.reminders.you') : (senderDisplayName(item) ?? ''),
    sent: item.timestamp,
  };
}
