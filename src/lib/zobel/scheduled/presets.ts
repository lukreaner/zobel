/**
 * When a message can be scheduled for at a tap, as Beeper offers it: in one or two hours, this
 * evening, tomorrow morning, at the weekend and next week. Times of day are the device's own.
 */

export type SchedulePresetId =
  | 'hour'
  | 'twoHours'
  | 'evening'
  | 'tomorrow'
  | 'weekend'
  | 'nextWeek';

export interface SchedulePresetTime {
  id: SchedulePresetId;
  at: number;
}

const HOUR = 60 * 60 * 1000;
/** Closer than this, "this evening" would be all but now. */
const SOON = 5 * 60 * 1000;

/** The evening the evening preset means, and the morning the others do. */
export const EVENING_HOUR = 18;
export const MORNING_HOUR = 9;

function at(base: Date, daysAhead: number, hour: number): number {
  const day = new Date(base);
  day.setDate(day.getDate() + daysAhead);
  day.setHours(hour, 0, 0, 0);
  return day.getTime();
}

/** Days from `day` (0 Sunday … 6 Saturday) to the next `target` day, a week if it is today. */
function daysUntil(day: number, target: number): number {
  const days = (target - day + 7) % 7;
  return days === 0 ? 7 : days;
}

/**
 * The presets for now. "This evening" only while the evening is still ahead, and "this
 * weekend" only while Saturday is: on a Saturday or Sunday the weekend has begun, and next week
 * comes first.
 */
export function schedulePresets(now: number): SchedulePresetTime[] {
  const today = new Date(now);
  const weekday = today.getDay();
  const presets: SchedulePresetTime[] = [
    { id: 'hour', at: now + HOUR },
    { id: 'twoHours', at: now + 2 * HOUR },
  ];
  const evening = at(today, 0, EVENING_HOUR);
  if (evening > now + SOON) presets.push({ id: 'evening', at: evening });
  presets.push({ id: 'tomorrow', at: at(today, 1, MORNING_HOUR) });
  if (weekday >= 1 && weekday <= 5) {
    presets.push({ id: 'weekend', at: at(today, daysUntil(weekday, 6), MORNING_HOUR) });
  }
  presets.push({ id: 'nextWeek', at: at(today, daysUntil(weekday, 1), MORNING_HOUR) });
  return presets;
}
