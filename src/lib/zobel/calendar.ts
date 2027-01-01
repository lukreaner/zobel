import type { Rpc } from '#src/generated/protocol';
import {
  buildEvent,
  localToEpoch,
  readEntries,
  wallTime,
  type CalendarDraft,
  type CalendarItem,
  type Occurrence,
} from '#lib/calendar/calendar-events.js';
import { HOUR_MS, startOfDay } from '#lib/day.js';
import { isRecord } from '#lib/guards.js';
import { calendarWallTimes } from '#lib/model/model.js';

export function newEventStart(day: number | null, now: number): number {
  if (day === null) return Math.ceil(now / HOUR_MS) * HOUR_MS;
  const at = new Date(day);
  if (startOfDay(now) !== day) return at.setHours(9, 0, 0, 0);
  const today = new Date(now);
  return at.setHours(Math.min(23, today.getHours() + 1), 0, 0, 0);
}

type EventData = Record<string, unknown>;
export type Scope = 'one' | 'following' | 'all';
export interface CalendarChange {
  scope: Scope;
  item: CalendarItem;
  /** When editing part of a series, this replaces the original after the new event is saved. */
  remaining?: EventData;
}

function setOverrides(event: EventData, entries: [string, unknown][]): void {
  if (entries.length) event.recurrenceOverrides = Object.fromEntries(entries);
  else delete event.recurrenceOverrides;
}

export function changeFor({ item, recurrenceId: id }: Occurrence, scope: Scope): CalendarChange {
  const rule = item.recurrence;
  if (!id || !rule?.modelled || scope === 'all' || (scope === 'following' && id === item.start)) {
    return { scope: 'all', item };
  }
  const remaining = { ...item.raw };
  const overrides = isRecord(remaining.recurrenceOverrides) ? remaining.recurrenceOverrides : {};
  const raw: EventData = { ...item.raw, start: id };
  if (scope === 'one') {
    remaining.recurrenceOverrides = { ...overrides, [id]: { excluded: true } };
    delete raw.recurrenceOverrides;
    delete raw.recurrenceRules;
    delete raw.excludedRecurrenceRules;
    return { scope, remaining, item: { ...item, raw, start: id, recurrence: null } };
  }

  // The model's wall times are exclusive of id and count even the excluded slots.
  const rules = item.raw.recurrenceRules;
  const first: unknown = Array.isArray(rules) ? rules[0] : null;
  if (!isRecord(first)) throw new Error('Missing calendar rule');
  const count = rule.count === null ? null : rule.count - calendarWallTimes(item, id).length;
  const earlier = { ...first };
  delete earlier.count;
  // Calendar arithmetic on wall dates, independent of both device and event offsets.
  earlier.until = new Date(Date.parse(id.slice(0, 10) + 'T00:00:00Z') - 1000)
    .toISOString()
    .slice(0, 19);
  remaining.recurrenceRules = [earlier];
  if (count !== null) raw.recurrenceRules = [{ ...first, count }];
  const entries = Object.entries(overrides);
  setOverrides(
    remaining,
    entries.filter(([key]) => key < id)
  );
  setOverrides(
    raw,
    entries.filter(([key]) => key >= id)
  );
  return { scope, remaining, item: { ...item, raw, start: id, recurrence: { ...rule, count } } };
}

/** An exclusion belongs to a slot in the series. If the time changes, its old key
 * would silently bring the skipped event back. Count in wall time, including gaps. */
function moveOverrides(item: CalendarItem, event: EventData): void {
  const { start, recurrenceOverrides } = event;
  const rule = item.recurrence;
  if (
    !rule?.modelled ||
    typeof start !== 'string' ||
    start === item.start ||
    !isRecord(recurrenceOverrides)
  )
    return;
  const last = Object.keys(recurrenceOverrides).sort().at(-1);
  if (!last) return;
  const slots = calendarWallTimes(item, last + 'Z');
  const moved = calendarWallTimes(
    { ...item, start, recurrence: { ...rule, count: slots.length } },
    '9999-12-31T23:59:59'
  );
  const ids = new Map(slots.map((id, index) => [id, moved[index]]));
  setOverrides(
    event,
    Object.entries(recurrenceOverrides).map(([id, patch]) => [ids.get(id) ?? id, patch])
  );
}

function editedEvent(
  draft: CalendarDraft,
  change: CalendarChange | null,
  uid: string,
  now: number
): EventData {
  const item = change?.item;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const event = buildEvent(
    change?.scope === 'one' ? { ...draft, frequency: null, until: null } : draft,
    item?.raw ?? null,
    uid,
    now,
    zone
  );
  if (!item) return event;
  // The form shows device time. A series must keep its own wall clock across DST changes.
  if (!draft.allDay && !item.all_day) {
    event.timeZone = item.time_zone;
    event.start =
      draft.start === localToEpoch(item.start, item.time_zone)
        ? item.start
        : wallTime(draft.start, item.time_zone);
  }
  if (
    item.recurrence &&
    draft.frequency === item.recurrence.frequency &&
    draft.until === (item.recurrence.until?.slice(0, 10) ?? null)
  ) {
    // Preserve precise until times and rule parts the form cannot express.
    event.recurrenceRules = item.raw.recurrenceRules;
  }
  if (!draft.frequency) delete event.recurrenceOverrides;
  else if (draft.frequency === item.recurrence?.frequency) moveOverrides(item, event);
  return event;
}

interface CalendarRpc {
  calendar: Pick<Rpc['calendar'], 'saveEvent' | 'subscribe'>;
  timeline: Pick<Rpc['timeline'], 'unsubscribe'>;
  messages: Pick<Rpc['messages'], 'redact'>;
}

export async function writeCalendarChange(
  rpc: CalendarRpc,
  room_id: string,
  change: CalendarChange | null,
  draft: CalendarDraft | null
): Promise<void> {
  const replaces = change?.item.event_id ?? null;
  const redact = (event_id: string) =>
    rpc.messages.redact({ room_id, event_id, reason: null, thread_root: null });
  const now = Date.now();
  const remaining = change?.remaining;
  const event =
    draft &&
    editedEvent(draft, change, !change || remaining ? crypto.randomUUID() : change.item.uid, now);
  if (!remaining) {
    if (event) await rpc.calendar.saveEvent({ room_id, event, replaces });
    else if (replaces) await redact(replaces);
    return;
  }
  const replacement = { ...remaining, updated: new Date(now).toISOString() };
  try {
    if (event) await rpc.calendar.saveEvent({ room_id, event, replaces: null });
    await rpc.calendar.saveEvent({ room_id, event: replacement, replaces });
  } catch (error) {
    // saveEvent returns no ID and can fail after posting but before redacting.
    // Only undo our writes if the original still exists.
    const logFailure = (cause: unknown) => {
      console.warn('[zobel calendar] undoing a failed change', cause);
    };
    const view = await rpc.calendar.subscribe({ room_id }).catch(logFailure);
    if (view) await rpc.timeline.unsubscribe({ subscription: view.subscription }).catch(logFailure);
    if (view && !view.failed && view.calendar) {
      const current = readEntries(view.calendar.entries);
      if (current.some((entry) => entry.event_id === replaces)) {
        for (const entry of current) {
          if (
            (event && entry.uid === event.uid) ||
            (entry.uid === remaining.uid &&
              entry.raw.updated === replacement.updated &&
              entry.event_id !== replaces)
          ) {
            await redact(entry.event_id).catch(logFailure);
          }
        }
      }
    }
    throw error;
  }
}
