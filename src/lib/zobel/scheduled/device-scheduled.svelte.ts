/**
 * Scheduled messages that this device sends itself (the composer's long press on send → "On this
 * device"). Sable schedules only through the homeserver (MSC4140 delayed events), which many
 * servers do not offer, and only in unencrypted chats. A message scheduled here waits on the
 * device and goes out through the ordinary send, encrypted where the chat is, once its time has
 * come and Zobel is open; if Zobel was closed at the time, as soon as it opens again.
 *
 * Either kind can be set to be dropped when someone else writes in the chat before it goes out
 * ("Cancel on new message", as in Beeper). The app watches the chat for that while it runs; for
 * a message on the server it cancels the delayed event.
 */
import { SvelteMap } from 'svelte/reactivity';

import type { PerMessageProfileView } from '#src/generated/protocol';
import { readJson, writeJson } from '#lib/platform/local-json.js';

export interface DeviceScheduled {
  id: string;
  roomId: string;
  body: string;
  formatted: string | null;
  persona: PerMessageProfileView | null;
  dueTs: number;
  createdAt: number;
  cancelOnNew: boolean;
  /** When this device last began to send it, so that it is not sent twice at once. */
  sendingAt?: number;
}

/**
 * What Zobel keeps of a message scheduled on the server: whether it is to be cancelled on a new
 * message, and, for one that went to the server encrypted, its text and time. The server lists
 * only unencrypted ones (Sable's `scheduled_messages`), so an encrypted one is listed from here.
 */
export interface ServerWatch {
  delayId: string;
  roomId: string;
  createdAt: number;
  cancelOnNew?: boolean;
  body?: string;
  formatted?: string | null;
  dueTs?: number;
}

const STORAGE_KEY = 'zobel-scheduled-messages';
const WATCH_KEY = 'zobel-scheduled-server-watch';
/** An id of a message waiting on the device, unlike the server's delay ids. */
export const DEVICE_ID_PREFIX = 'zobel-device-';
/** After this long a send that never finished counts as failed and is tried again. */
const SENDING_STALE_MS = 60_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseScheduled(value: unknown): [string, DeviceScheduled][] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is DeviceScheduled =>
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        entry.id.startsWith(DEVICE_ID_PREFIX) &&
        typeof entry.roomId === 'string' &&
        typeof entry.body === 'string' &&
        typeof entry.dueTs === 'number' &&
        typeof entry.createdAt === 'number'
    )
    .map((entry) => [
      entry.id,
      {
        ...entry,
        formatted: typeof entry.formatted === 'string' ? entry.formatted : null,
        persona: isRecord(entry.persona) ? entry.persona : null,
        cancelOnNew: (entry as { cancelOnNew?: unknown }).cancelOnNew === true,
      },
    ]);
}

function parseWatch(value: unknown): [string, ServerWatch][] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is ServerWatch =>
        isRecord(entry) &&
        typeof entry.delayId === 'string' &&
        typeof entry.roomId === 'string' &&
        typeof entry.createdAt === 'number'
    )
    .map((entry) => [
      entry.delayId,
      {
        delayId: entry.delayId,
        roomId: entry.roomId,
        createdAt: entry.createdAt,
        // Kept from before there was a choice: a watched message is one to cancel.
        cancelOnNew: (entry as { cancelOnNew?: unknown }).cancelOnNew !== false,
        ...(typeof entry.body === 'string' ? { body: entry.body } : {}),
        ...(typeof entry.formatted === 'string' ? { formatted: entry.formatted } : {}),
        ...(typeof entry.dueTs === 'number' ? { dueTs: entry.dueTs } : {}),
      },
    ]);
}

const scheduled = new SvelteMap<string, DeviceScheduled>(readJson(STORAGE_KEY, parseScheduled, []));
const watched = new SvelteMap<string, ServerWatch>(readJson(WATCH_KEY, parseWatch, []));

function persist(): void {
  writeJson(STORAGE_KEY, [...scheduled.values()], '[zobel] scheduled messages not stored');
}

function persistWatch(): void {
  writeJson(WATCH_KEY, [...watched.values()], '[zobel] scheduled message watch not stored');
}

export function isDeviceScheduled(id: string): boolean {
  return id.startsWith(DEVICE_ID_PREFIX);
}

/** The messages waiting on this device for a chat, the soonest first. */
export function deviceScheduledIn(roomId: string): DeviceScheduled[] {
  return [...scheduled.values()]
    .filter((entry) => entry.roomId === roomId)
    .sort((a, b) => a.dueTs - b.dueTs);
}

export function deviceScheduled(id: string): DeviceScheduled | undefined {
  return scheduled.get(id);
}

export function scheduleOnDevice(
  entry: Omit<DeviceScheduled, 'id' | 'createdAt'>,
  now = Date.now()
): DeviceScheduled {
  const id = `${DEVICE_ID_PREFIX}${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const created: DeviceScheduled = { ...entry, id, createdAt: now };
  scheduled.set(id, created);
  persist();
  return created;
}

export function cancelOnDevice(id: string): void {
  if (scheduled.delete(id)) persist();
}

/**
 * Remembers a message scheduled on the server: to cancel it on a new message, and, for one that
 * went encrypted, its text and time for the list.
 */
export function watchServerScheduled(
  delayId: string,
  roomId: string,
  details: { cancelOnNew: boolean; body?: string; formatted?: string | null; dueTs?: number },
  now = Date.now()
): void {
  if (!details.cancelOnNew && details.body === undefined) return;
  watched.set(delayId, { delayId, roomId, createdAt: now, ...details });
  persistWatch();
}

/** Encrypted messages on the server for a chat, which only Zobel can list. */
export function serverEncryptedIn(roomId: string, now = Date.now()): ServerWatch[] {
  return [...watched.values()]
    .filter(
      (watch) =>
        watch.roomId === roomId &&
        watch.body !== undefined &&
        (watch.dueTs === undefined || watch.dueTs > now)
    )
    .sort((a, b) => (a.dueTs ?? 0) - (b.dueTs ?? 0));
}

export function forgetServerScheduled(delayId: string): void {
  if (watched.delete(delayId)) persistWatch();
}

export function serverScheduledCancelsOnNew(delayId: string): boolean {
  return watched.get(delayId)?.cancelOnNew === true;
}

/** What the scheduler needs of the app. */
export interface SchedulerHost {
  send: (entry: DeviceScheduled) => Promise<void>;
  cancelServer: (delayId: string) => Promise<void>;
  /** The newest message in a chat: whether it is the reader's own, and when it was sent. */
  latest: (roomId: string) => { own: boolean; timestamp: number | null } | null;
  /** Something was dropped because someone wrote first, or a message went out late. */
  notify: (event: 'cancelled' | 'late', entry: { roomId: string; body?: string }) => void;
}

/** Someone other than the reader has written since `since`. */
function someoneWrote(host: SchedulerHost, roomId: string, since: number): boolean {
  const latest = host.latest(roomId);
  return latest !== null && !latest.own && latest.timestamp !== null && latest.timestamp > since;
}

/** A message that is overdue by more than this went out while Zobel was closed. */
const LATE_MS = 2 * 60_000;

/**
 * One look at everything scheduled: drops what someone has answered first, and sends what is
 * due. Runs on a timer, when the app comes back to the screen and when anything changes.
 */
export async function checkScheduled(host: SchedulerHost, now = Date.now()): Promise<void> {
  for (const watch of [...watched.values()]) {
    // Gone out by now: the server sent it.
    if (watch.dueTs !== undefined && watch.dueTs <= now) {
      forgetServerScheduled(watch.delayId);
      continue;
    }
    if (watch.cancelOnNew !== true || !someoneWrote(host, watch.roomId, watch.createdAt)) continue;
    forgetServerScheduled(watch.delayId);
    try {
      await host.cancelServer(watch.delayId);
      host.notify('cancelled', { roomId: watch.roomId });
    } catch (error) {
      console.debug('[zobel] cancelling a scheduled message on the server failed', error);
    }
  }
  for (const entry of [...scheduled.values()]) {
    if (entry.cancelOnNew && someoneWrote(host, entry.roomId, entry.createdAt)) {
      cancelOnDevice(entry.id);
      host.notify('cancelled', entry);
      continue;
    }
    if (entry.dueTs > now) continue;
    if (entry.sendingAt !== undefined && now - entry.sendingAt < SENDING_STALE_MS) continue;
    scheduled.set(entry.id, { ...entry, sendingAt: now });
    persist();
    try {
      await host.send(entry);
      cancelOnDevice(entry.id);
      if (now - entry.dueTs > LATE_MS) host.notify('late', entry);
    } catch (error) {
      console.warn('[zobel] sending a scheduled message failed; it is tried again', error);
      const current = scheduled.get(entry.id);
      if (current) {
        scheduled.set(entry.id, { ...current, sendingAt: undefined });
        persist();
      }
    }
  }
}

/** How often the scheduler looks while the app is open. */
const TICK_MS = 10_000;

/** Starts sending what is due while the app runs. */
export function runScheduler(host: SchedulerHost): () => void {
  let stopped = false;
  let running = false;
  const check = (): void => {
    if (stopped || running) return;
    running = true;
    void checkScheduled(host).finally(() => {
      running = false;
    });
  };
  // The soonest message gets a timer of its own, so that it goes out on the minute.
  let soon: ReturnType<typeof setTimeout> | undefined;
  const plan = (): void => {
    clearTimeout(soon);
    const next = Math.min(...[...scheduled.values()].map((entry) => entry.dueTs));
    if (!Number.isFinite(next)) return;
    soon = setTimeout(check, Math.min(Math.max(next - Date.now(), 0), 2 ** 31 - 1));
  };
  const interval = setInterval(() => {
    check();
    plan();
  }, TICK_MS);
  const visible = (): void => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', visible);
  check();
  plan();
  return () => {
    stopped = true;
    clearInterval(interval);
    clearTimeout(soon);
    document.removeEventListener('visibilitychange', visible);
  };
}

/** Plans the timer anew and looks once, when something was scheduled or dropped. */
export function scheduledChanged(): number {
  return scheduled.size + watched.size;
}
