import { openDB, type DBSchema } from 'idb';
import { isRecord } from '#lib/guards.js';

// This projection is also understood by the Android receiver. Never publish
// profile names, network labels or any of the rest of the private organizer.
export interface Schedule {
  from: string;
  until: string;
  days: number[];
  scheduled: boolean;
  mentions: boolean;
  direct: boolean;
  repeat: boolean;
  calls: boolean;
}
export interface Rule {
  id: string;
  profile: Schedule;
  targeted: boolean;
  blocked: string[];
  allowed: string[];
}
export type Override = { id: string; until: number } | null;

export function compactRule({ id, profile, targeted, blocked, allowed }: Rule): Rule {
  const { from, until, days, scheduled, mentions, direct, calls, repeat } = profile;
  return {
    id,
    targeted,
    blocked,
    allowed,
    profile: { from, until, days, scheduled, mentions, direct, calls, repeat },
  };
}

export function isScheduled(p: Schedule, date: Date): boolean {
  if (!p.scheduled) return false;
  const time =
    String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  const today = date.getDay();
  if (p.from < p.until) return p.days.includes(today) && time >= p.from && time < p.until;
  return (
    (time >= p.from && p.days.includes(today)) ||
    (time < p.until && p.days.includes((today + 6) % 7))
  );
}

export function activeRule<T extends Rule>(
  rules: readonly T[],
  override: Override,
  now = Date.now()
): T | undefined {
  if (override && override.until > now) return rules.find((r) => r.id === override.id);
  if (!rules.length) return undefined;
  const date = new Date(now);
  return rules.find((r) => isScheduled(r.profile, date));
}

// Wake only at actual wall-clock boundaries. Construct local dates rather than
// adding 24 hours, as a local day can be shorter or longer than that.
export function nextBoundary(
  rules: readonly Rule[],
  override: Override,
  now: number
): number | undefined {
  if (override && override.until > now) return override.until;
  let next = Infinity;
  const date = new Date(now);
  const day = date.getDay();
  for (const { profile } of rules) {
    if (!profile.scheduled) continue;
    for (const weekday of profile.days) {
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) continue;
      const offset = (weekday + 7 - day) % 7;
      for (const end of [false, true]) {
        const [hour, minute] = (end ? profile.until : profile.from).split(':').map(Number);
        const overnight = end && profile.from >= profile.until ? 1 : 0;
        const candidate = new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate() + offset + overnight,
          hour,
          minute
        );
        // Yesterday's overnight interval, or next week's occurrence.
        if (offset === 6 && overnight) candidate.setDate(candidate.getDate() - 7);
        if (candidate.getTime() <= now) candidate.setDate(candidate.getDate() + 7);
        next = Math.min(next, candidate.getTime());
      }
    }
  }
  return Number.isFinite(next) ? next : undefined;
}

export function blocked(
  rule: Rule | undefined,
  room: string,
  direct = false,
  mention = false,
  call = false
): boolean {
  if (!rule || rule.allowed.includes(room)) return false;
  if (
    (rule.profile.direct && direct) ||
    (rule.profile.mentions && mention) ||
    (rule.profile.calls && call)
  )
    return false;
  return !rule.targeted || rule.blocked.includes(room);
}

interface RecentCall {
  caller: string;
  event: string;
  time: number;
  muted: boolean;
}

// One invite can be delivered to multiple observers or retried. Preserve each
// decision for the whole three-minute window, not just for the most recent call.
export function repeatedCallMuted(
  history: RecentCall[],
  caller: string,
  event: string,
  now: number
): boolean {
  if (!caller || !event) return true;
  let repeat = false;
  for (let i = history.length - 1; i >= 0; i--) {
    const previous = history[i];
    if (previous.time > now || previous.time < now - 180000) history.splice(i, 1);
    else if (previous.caller === caller) {
      if (previous.event === event) return previous.muted;
      repeat = true;
    }
  }
  history.push({ caller, event, time: now, muted: !repeat });
  if (history.length > 64) history.shift();
  return !repeat;
}

export function mentionsOwner(content: unknown, owner: string | null): boolean {
  if (!owner || !isRecord(content)) return false;
  const mentions = content['m.mentions'];
  return (
    isRecord(mentions) &&
    (mentions.room === true ||
      (Array.isArray(mentions.user_ids) && mentions.user_ids.includes(owner)))
  );
}

// The shared push model deliberately folds sound and highlight into "noisy".
// Only a real mention or explicit highlight should bypass a quiet schedule.
export function highlighted(raw: string | undefined, owner: string | null): boolean {
  if (!raw) return false;
  try {
    const envelope: unknown = JSON.parse(raw);
    if (!isRecord(envelope)) return false;
    const wrapped = envelope.notification ?? envelope;
    const event: unknown = typeof wrapped === 'string' ? JSON.parse(wrapped) : wrapped;
    if (!isRecord(event)) return false;
    if (mentionsOwner(event.content, owner)) return true;
    return (
      Array.isArray(event.devices) &&
      event.devices.some(
        (device: unknown) =>
          isRecord(device) && isRecord(device.tweaks) && device.tweaks.highlight === true
      )
    );
  } catch {
    return false;
  }
}

interface QuietDatabase extends DBSchema {
  policy: { key: string; value: { rules: Rule[]; override: Override } };
  calls: { key: string; value: RecentCall[] };
}

function database() {
  return openDB<QuietDatabase>('zobel-quiet', 2, {
    upgrade(db, old) {
      if (old < 1) db.createObjectStore('policy');
      if (old < 2) db.createObjectStore('calls');
    },
  });
}

function storageKey(owner: string, server: string | null): string {
  return server ? JSON.stringify([server, owner]) : owner;
}

export async function publishWebQuiet(
  owner: string,
  rules: readonly Rule[],
  override: Override,
  server: string | null = null
) {
  if (!owner || typeof indexedDB === 'undefined') return;
  const key = storageKey(owner, server);
  const db = await database();
  try {
    if (rules.length) await db.put('policy', { rules: rules.map(compactRule), override }, key);
    else {
      const tx = db.transaction(['policy', 'calls'], 'readwrite');
      await Promise.all([
        tx.objectStore('policy').delete(key),
        tx.objectStore('calls').delete(key),
        tx.done,
      ]);
    }
  } finally {
    db.close();
  }
}

async function fingerprint(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash)).join('.');
}

export async function quietPush(
  owner: string | null,
  room: string,
  call: boolean,
  mention: boolean,
  sender?: string,
  event?: string | null,
  server: string | null = null
) {
  if (!owner || typeof indexedDB === 'undefined') return false;
  const key = storageKey(owner, server);
  const db = await database();
  try {
    const stored = await db.get('policy', key);
    if (!stored) return false;
    const rule = activeRule(stored.rules, stored.override);
    if (!rule || !blocked(rule, room, false, !call && mention, call)) return false;
    if (!call || !rule.profile.repeat || !sender || !event || !globalThis.isSecureContext)
      return true;
    const [caller, invite] = await Promise.all([
      fingerprint(JSON.stringify([key, rule.id, sender])),
      fingerprint(event),
    ]);
    // Keep retries and simultaneous service worker events ordered across restarts.
    const tx = db.transaction('calls', 'readwrite');
    const history = (await tx.store.get(key)) ?? [];
    const muted = repeatedCallMuted(history, caller, invite, Date.now());
    await tx.store.put(history, key);
    await tx.done;
    return muted;
  } finally {
    db.close();
  }
}
