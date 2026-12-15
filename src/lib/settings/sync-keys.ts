import {
  OPTIONAL_SYNC_KEYS,
  NON_SYNCABLE_KEYS,
  PREFERENCE_KEYS,
  canChooseSync,
  type Preferences,
} from './definitions.js';

export const SETTINGS_ACCOUNT_DATA_TYPE = 'moe.sable.next.settings';

export function syncBaseKey(accountId: string, eventType: string): string {
  return `sable-sync-base:${accountId}:${eventType}`;
}

// Older clients discard device-only keys but preserve unknown keys during a write.
export function wireKey(key: keyof Preferences): string {
  return OPTIONAL_SYNC_KEYS.has(key) ? `zobel.${key}` : key;
}

export const accountKeys = PREFERENCE_KEYS.filter(canChooseSync);
export const fileKeys = PREFERENCE_KEYS.filter((key) => !NON_SYNCABLE_KEYS.has(key));

export function readWireValues(raw: Record<string, unknown>, keys: readonly (keyof Preferences)[]) {
  const values: Partial<Record<keyof Preferences, unknown>> = {};
  for (const key of keys) {
    const name = wireKey(key);
    if (Object.hasOwn(raw, name)) values[key] = raw[name];
  }
  return values;
}
