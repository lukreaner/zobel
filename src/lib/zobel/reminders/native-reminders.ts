/**
 * Reminders on Android: handed to the system's alarms through the notification plugin, which
 * raises them with Zobel closed and after a restart of the phone. A tap opens the chat at the
 * message, as for any notification of a message (`readTarget` in native-notifications.ts).
 */
import { invoke } from '@tauri-apps/api/core';

import { readJson, writeJson } from '#lib/platform/local-json.js';
import { isAndroid } from '#lib/platform/os.js';

import type { Reminder } from './reminders.svelte.js';

const PLANNED_KEY = 'zobel-reminders-planned';
const CHANNEL = 'zobel-reminders';
/** Android's `IMPORTANCE_HIGH`: shows itself, as a reminder should. */
const HIGH = 4;

/** By user and reminder: the notification's number and what it was planned with. */
type Planned = Record<string, { number: number; mark: string }>;

export function remindsNatively(): boolean {
  return isAndroid();
}

/** A stable positive 31-bit number for a reminder, as Android numbers notifications. */
export function notificationNumber(key: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 1) | 1;
}

export interface NativeText {
  channel: string;
  title: (entry: Reminder) => string;
  body: (entry: Reminder) => string;
}

let queue: Promise<void> = Promise.resolve();

/** Plans what is to come and cancels what is not any more. In call order. */
export function planNatively(
  entries: readonly Reminder[],
  userId: string,
  text: NativeText
): Promise<void> {
  queue = queue
    .then(() => plan(entries, userId, text))
    .catch((error: unknown) => {
      console.warn('[zobel] reminders could not be planned', error);
    });
  return queue;
}

async function plan(entries: readonly Reminder[], userId: string, text: NativeText): Promise<void> {
  const planned = new Map(Object.entries(readJson<Planned>(PLANNED_KEY, (v) => v as Planned, {})));
  const store = (): void => {
    writeJson(PLANNED_KEY, Object.fromEntries(planned));
  };
  const wanted = new Map(
    entries.map((entry) => {
      const title = text.title(entry);
      const body = text.body(entry);
      return [
        `${userId} ${entry.id}`,
        { entry, title, body, mark: JSON.stringify([entry.at, title, body]) },
      ];
    })
  );
  const gone = [...planned].filter(
    ([key, { mark }]) => key.startsWith(`${userId} `) && wanted.get(key)?.mark !== mark
  );
  if (gone.length > 0) {
    // One that has been raised by now is no longer waiting, and stays on the screen until read.
    const waiting = new Set(
      (await invoke<{ id: number }[]>('plugin:notifications|get_pending')).map(({ id }) => id)
    );
    const cancelled = gone.map(([, { number }]) => number).filter((id) => waiting.has(id));
    if (cancelled.length > 0) {
      await invoke('plugin:notifications|cancel', { notifications: cancelled });
    }
    for (const [key] of gone) planned.delete(key);
    store();
  }
  const fresh = [...wanted].filter(([key]) => !planned.has(key));
  if (fresh.length === 0) return;
  await invoke('plugin:notifications|create_channel', {
    channel: { id: CHANNEL, name: text.channel, importance: HIGH, vibration: true },
  });
  for (const [key, { entry, title, body, mark }] of fresh) {
    const number = notificationNumber(key);
    await invoke('plugin:notifications|notify', {
      options: {
        id: number,
        channelId: CHANNEL,
        icon: 'notification_icon',
        title,
        body,
        autoCancel: true,
        schedule: {
          at: { date: new Date(entry.at).toISOString(), repeating: false, allowWhileIdle: true },
        },
        extra: { user_id: userId, room_id: entry.roomId, event_id: entry.eventId },
      },
    });
    planned.set(key, { number, mark });
    store();
  }
}

/** Takes a reminder that was opened or ticked off out of the notification shade. */
export async function dismissNatively(entry: Reminder, userId: string): Promise<void> {
  if (!remindsNatively()) return;
  await invoke('plugin:notifications|cancel', {
    notifications: [notificationNumber(`${userId} ${entry.id}`)],
  }).catch((error: unknown) => {
    console.debug('[zobel] a reminder stayed in the shade', error);
  });
}
