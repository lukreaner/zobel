/**
 * Reminders: a message comes back at a time the reader chose, and a chat put off ("snoozed")
 * leaves the list until then, or until someone writes in it. What is due stands above the list
 * of chats until it is opened or ticked off. Kept per account on the device and synced as
 * account data of their own, sealed, as a reminder quotes its message.
 *
 * `runReminders` raises them: on Android the system does it at the minute, with Zobel closed too
 * (`native-reminders.ts`); elsewhere the app itself, while it runs.
 */
import { SvelteMap } from 'svelte/reactivity';

import type { RoomListItemView } from '#src/generated/protocol';
import { isRecord } from '#lib/guards.js';
import { readJson, writeJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';

import { sealing } from '../sealing.svelte.js';

export interface Reminder {
  /** The event for a message, `chat:<room>` for a chat put off. */
  id: string;
  roomId: string;
  eventId: string | null;
  /** What the message says, as far as a list shows it. */
  text: string;
  /** Who wrote it. */
  name: string;
  at: number;
  created: number;
}

export const REMINDERS_ACCOUNT_DATA_TYPE = 'io.github.lukreaner.zobel.reminders';
const DOCUMENT_VERSION = 1;
const STORAGE_KEY = 'zobel-reminders';
const TEXT_LIMIT = 200;
/** A timer cannot wait longer than this. */
const LONGEST_TIMER = 2 ** 31 - 1;

export function parseReminders(value: unknown): Reminder[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is Reminder =>
      isRecord(entry) &&
      typeof entry.id === 'string' &&
      typeof entry.roomId === 'string' &&
      (entry.eventId === null || typeof entry.eventId === 'string') &&
      typeof entry.text === 'string' &&
      typeof entry.name === 'string' &&
      Number.isFinite(entry.at) &&
      Number.isFinite(entry.created)
  );
}

const reminders = new SvelteMap<string, Reminder>();
let account = $state<string | null>(null);
/** The time as of which reminders are due: moves on when one is, not every minute. */
let clock = $state(Date.now());

function storageKey(): string {
  return `${STORAGE_KEY}:${account ?? ''}`;
}

function persist(): void {
  if (account === null) return;
  writeJson(storageKey(), [...reminders.values()], '[zobel] reminders not stored');
}

function replaceAll(next: readonly Reminder[]): void {
  for (const id of [...reminders.keys()]) {
    if (!next.some((entry) => entry.id === id)) reminders.delete(id);
  }
  for (const entry of next) reminders.set(entry.id, entry);
}

/** Shows the reminders of the account that is signed in. */
export function useReminderAccount(userId: string | null): void {
  if (userId === account) return;
  account = userId;
  clock = Date.now();
  replaceAll(userId === null ? [] : readJson(storageKey(), parseReminders, []));
}

export function chatReminderId(roomId: string): string {
  return `chat:${roomId}`;
}

export function reminderFor(id: string | null | undefined): Reminder | undefined {
  return id ? reminders.get(id) : undefined;
}

export function allReminders(): Reminder[] {
  return [...reminders.values()];
}

export function setReminder(
  entry: Omit<Reminder, 'created'>,
  now = Date.now()
): Reminder | undefined {
  const before = reminders.get(entry.id);
  const { id, roomId, eventId, name, at } = entry;
  const text = entry.text.replace(/\s+/g, ' ').trim();
  reminders.set(id, {
    id,
    roomId,
    eventId,
    name,
    at,
    text: text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT - 1)}…` : text,
    created: now,
  });
  clock = now;
  persist();
  return before;
}

export function dropReminder(id: string): Reminder | undefined {
  const entry = reminders.get(id);
  if (entry && reminders.delete(id)) persist();
  return entry;
}

/** Puts back what an "Undo" takes back. */
export function restoreReminder(entry: Reminder): void {
  reminders.set(entry.id, entry);
  persist();
}

export function isDue(entry: Reminder): boolean {
  return entry.at <= clock;
}

/** What is due, the longest waiting first. */
export function dueReminders(): Reminder[] {
  return allReminders()
    .filter(isDue)
    .sort((a, b) => a.at - b.at);
}

/** The messages in these chats still to come back, the soonest first. */
export function comingReminders(inRoom: (roomId: string) => boolean): Reminder[] {
  return allReminders()
    .filter((entry) => entry.eventId !== null && !isDue(entry) && inRoom(entry.roomId))
    .sort((a, b) => a.at - b.at);
}

/** Whether a chat stays away from the list: put off, not due yet, and nothing came after. */
export function isSnoozed(room: RoomListItemView | undefined, roomId = room?.room_id): boolean {
  if (!roomId) return false;
  const entry = reminders.get(chatReminderId(roomId));
  if (!entry || isDue(entry)) return false;
  return (room?.latest_event?.timestamp ?? 0) <= entry.created;
}

/** What raising reminders needs of the app. */
export interface ReminderHost {
  /** Raises one that has just become due, where the system does not do it. */
  raise: (entry: Reminder) => void;
  /** Hands all that are still to come to the system. */
  plan?: (entries: readonly Reminder[], userId: string) => void;
  latest: (roomId: string) => { own: boolean; timestamp: number | null } | null;
}

const RAISED_KEY = 'zobel-reminders-raised';

/** Which reminders this device has raised, so that none is raised again after a restart. */
function raisedBefore(entry: Reminder): boolean {
  const raised = readJson<Record<string, number>>(
    RAISED_KEY,
    (value) => (isRecord(value) ? (value as Record<string, number>) : {}),
    {}
  );
  if (raised[entry.id] === entry.at) return true;
  const kept = Object.fromEntries(Object.entries(raised).filter(([id]) => reminders.has(id)));
  writeJson(RAISED_KEY, { ...kept, [entry.id]: entry.at });
  return false;
}

/**
 * Raises what is due and waits for the next. To be started anew whenever a reminder or a chat
 * changes: a chat put off that the reader has written in since is done with.
 */
export function runReminders(host: ReminderHost): () => void {
  const now = Date.now();
  for (const entry of allReminders()) {
    if (entry.eventId !== null) continue;
    const latest = host.latest(entry.roomId);
    if (latest?.own && latest.timestamp !== null && latest.timestamp > entry.created) {
      dropReminder(entry.id);
    }
  }
  const entries = allReminders();
  const coming = entries.filter((entry) => entry.at > now);
  if (account !== null) host.plan?.(coming, account);
  for (const entry of entries) {
    if (entry.at <= now && !raisedBefore(entry)) host.raise(entry);
  }
  const next = Math.min(...coming.map((entry) => entry.at));
  if (!Number.isFinite(next)) return () => {};
  const timer = setTimeout(
    () => {
      clock = Date.now();
    },
    Math.min(Math.max(next - now, 0) + 5, LONGEST_TIMER)
  );
  return () => {
    clearTimeout(timer);
  };
}

/** Read by the effect that runs the reminders: any change to them, and the time moving on. */
export function reminderRevision(): string {
  return `${account ?? ''} ${String(clock)} ${allReminders()
    .map((entry) => `${entry.id}@${String(entry.at)}`)
    .join(' ')}`;
}

/** Brings the time up to date, for an app that comes back after the device slept. */
export function wakeReminders(): void {
  const now = Date.now();
  if (allReminders().some((entry) => entry.at > clock && entry.at <= now)) clock = now;
}

function entriesOf(content: unknown): Map<string, Reminder> | null {
  if (!isRecord(content) || content.v !== DOCUMENT_VERSION) return null;
  return new Map(parseReminders(content.reminders).map((entry) => [entry.id, entry]));
}

/** Carries the reminders to the reader's other devices. */
export const remindersDocument: SyncedDocument = {
  eventType: REMINDERS_ACCOUNT_DATA_TYPE,
  sealed: true,
  enabled: () => sealing.possible,

  snapshot: () => ({ content: { v: DOCUMENT_VERSION, reminders: allReminders() } }),

  /** A reminder set on one device and one ticked off on another both count. */
  merge(base, local, remote) {
    const here = entriesOf(local);
    const there = entriesOf(remote);
    if (!here || !there) return remote;
    const before = entriesOf(base);
    const merged: Reminder[] = [];
    const ids = [...there.keys(), ...[...here.keys()].filter((id) => !there.has(id))];
    for (const id of ids) {
      const mine = here.get(id);
      const theirs = there.get(id);
      if (mine && theirs) merged.push(theirs.created > mine.created ? theirs : mine);
      // Only on one side: new there, or ticked off on the other since both had it.
      else {
        const only = mine ?? theirs;
        const known = before?.get(id);
        if (only && known?.created !== only.created) merged.push(only);
      }
    }
    return { v: DOCUMENT_VERSION, reminders: merged };
  },

  adopt(content, firstSync) {
    const next = entriesOf(content);
    if (!next) return reminders.size === 0;
    const kept = firstSync ? allReminders().filter((entry) => !next.has(entry.id)) : [];
    replaceAll([...next.values(), ...kept]);
    clock = Date.now();
    persist();
    return true;
  },
};
