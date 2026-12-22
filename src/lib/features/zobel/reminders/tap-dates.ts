import type { Attachment } from 'svelte/attachments';

import type { TimelineItemView } from '#src/generated/protocol';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { dateMarks } from '#lib/zobel/dates/date-marks.js';
import { showDate } from '#lib/zobel/reminders/sheet.svelte.js';

import { reminderTarget } from './target';

/** Older messages name nothing that is still ahead, short of a date months away. */
const RECENT_MS = 400 * 86_400_000;

/** Lets the times in a message be tapped (Settings → Timeline → "Tap times in messages"). */
export function tapDates(
  item: TimelineItemView,
  roomId: string
): Attachment<HTMLElement> | undefined {
  const { event_id: eventId, timestamp } = item;
  if (!preferences.tapDates || !eventId || Date.now() - timestamp > RECENT_MS) return undefined;
  return dateMarks(timestamp, (date) => {
    showDate(reminderTarget(item, roomId, eventId), date);
  });
}
