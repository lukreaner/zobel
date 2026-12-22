/** What the two sheets for times are open for: being reminded, and a time tapped in a message. */
import type { FoundDate } from '../dates/find-dates.js';
import type { Reminder } from './reminders.svelte.js';

export type ReminderTarget = Omit<Reminder, 'at' | 'created'> & {
  /** When the message was sent, from which "tomorrow" in it counts. */
  sent: number | null;
};

export const reminderSheet = $state<{ target: ReminderTarget | null }>({ target: null });
export const dateSheet = $state<{ target: ReminderTarget | null; date: FoundDate | null }>({
  target: null,
  date: null,
});

export function askReminder(target: ReminderTarget): void {
  reminderSheet.target = target;
}

export function showDate(target: ReminderTarget, date: FoundDate): void {
  dateSheet.target = target;
  dateSheet.date = date;
}
