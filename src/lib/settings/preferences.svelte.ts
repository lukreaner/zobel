import { untrack } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import {
  readJson,
  readText,
  removeLocalValue,
  writeJson,
  writeText,
} from '#lib/platform/local-json.js';
import { systemTimeFormat } from '#lib/platform/system-time-format.svelte.js';
import {
  SETTINGS_ACCOUNT_DATA_TYPE,
  syncBaseKey,
  readWireValues,
  accountKeys,
} from './sync-keys.js';
import { fillReplacedSettings, migrateSettings, SETTINGS_SCHEMA } from './migrations.js';
import {
  ACCOUNT_PREFERENCES,
  ACCOUNT_STORED_PREFERENCES,
  DEFAULTS,
  canChooseSync,
  OPTIONAL_SYNC_KEYS,
  REPLACED_SETTINGS,
  NON_SYNCABLE_KEYS,
  PREFERENCE_KEYS,
  sanitize,
  type LegacyWeekStart,
  type Preferences,
  type WeekStart,
} from './definitions.js';

const STORAGE_KEY = 'sable-preferences';
const ACCOUNT_STORAGE_KEY = 'sable-account-preferences';
const LEGACY_STORAGE_KEY = 'sable-timeline-preferences';
const LAST_ACCOUNT_KEY = 'sable-settings-account';

function read(key: string): Record<string, unknown> | null {
  return readJson(
    key,
    (parsed) =>
      typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null,
    null
  );
}

type Key = keyof Preferences;

// A local override keeps the effective value in the normal preference store so that
// background readers see it too. Preserve the latest account value separately for
// uploads of unrelated changes and for switching back to the account.
const syncExceptions = new SvelteSet<Key>();
const accountCopies = new SvelteMap<Key, unknown>();

function loadSelection(raw: unknown): void {
  syncExceptions.clear();
  accountCopies.clear();
  if (!raw || typeof raw !== 'object') return;
  const { exceptions, copies } = raw as Record<string, unknown>;
  if (Array.isArray(exceptions)) {
    for (const key of PREFERENCE_KEYS) {
      if (canChooseSync(key) && exceptions.includes(key)) syncExceptions.add(key);
    }
  }
  if (!copies || typeof copies !== 'object') return;
  const values = sanitize(copies as Record<string, unknown>, DEFAULTS);
  for (const key of PREFERENCE_KEYS) {
    if (canChooseSync(key) && !syncsPreference(key) && key in copies)
      accountCopies.set(key, values[key]);
  }
}

export function syncsPreference(key: Key): boolean {
  const primary = REPLACED_SETTINGS[key] ?? key;
  if (!canChooseSync(primary)) return false;
  return OPTIONAL_SYNC_KEYS.has(primary)
    ? syncExceptions.has(primary)
    : !syncExceptions.has(primary);
}

export function setPreferenceSync(keys: readonly Key[], enabled: boolean): void {
  const selected = new SvelteSet(
    keys.filter((key) => canChooseSync(key) && !locked.has(key) && syncsPreference(key) !== enabled)
  );
  if (!selected.size) return;
  // Never publish an existing device value when excluding a key before the first
  // sync. While paused, the last merge base holds the account's previous choice.
  const baseline =
    !enabled && !preferences.settingsSync && activeAccount
      ? read(syncBaseKey(activeAccount, SETTINGS_ACCOUNT_DATA_TYPE))?.settings
      : null;
  const previous =
    baseline && typeof baseline === 'object'
      ? readWireValues(baseline as Record<string, unknown>, accountKeys)
      : {};
  const copies = baseline ? sanitize(previous, DEFAULTS) : null;
  for (const key of PREFERENCE_KEYS) {
    const primary = REPLACED_SETTINGS[key] ?? key;
    if (!selected.has(primary)) continue;
    if (enabled) {
      // If no device has shared this key yet, keep our current choice as the first value.
      if (accountCopies.has(key)) {
        userValues.set(key, accountCopies.get(key));
        explicit.add(key);
        accountCopies.delete(key);
      }
    } else if (preferences.settingsSync && isExplicitPreference(key)) {
      accountCopies.set(key, userValues.get(key));
    } else if (copies && key in previous) {
      accountCopies.set(key, copies[key]);
    }
  }
  for (const key of selected) {
    if (enabled === OPTIONAL_SYNC_KEYS.has(key)) syncExceptions.add(key);
    else syncExceptions.delete(key);
  }
  resolvePolicy();
  persist();
}

export function hasAccountValue(key: Key): boolean {
  return syncsPreference(key) ? isExplicitPreference(key) : accountCopies.has(key);
}

export function accountValues(): Preferences {
  const values = { ...DEFAULTS };
  for (const key of accountKeys) {
    if (!hasAccountValue(key)) continue;
    Object.assign(values, {
      [key]: syncsPreference(key) ? preferences[key] : accountCopies.get(key),
    });
  }
  return values;
}

const explicit = new SvelteSet<keyof Preferences>();
const locked = new SvelteSet<keyof Preferences>();
const userValues = new SvelteMap<keyof Preferences, unknown>();
let deploymentDefaults: Partial<Preferences> = {};
let deploymentLocks: Partial<Preferences> = {};
let accountDefaults: Partial<Preferences> = {};
let accountLocks = $state.raw<Partial<Preferences>>({});

function load(): Preferences {
  if (typeof localStorage === 'undefined') return { ...DEFAULTS };

  const current = read(STORAGE_KEY) ?? read(LEGACY_STORAGE_KEY);
  if (!current) return { ...DEFAULTS };

  loadSelection(current.zobelSync);
  const stored = migrateSettings(current, current.schema);
  const loaded = sanitize(stored, DEFAULTS);
  for (const key of PREFERENCE_KEYS) {
    if (key in stored || loaded[key] !== DEFAULTS[key]) explicit.add(key);
  }
  return loaded;
}

export const preferences = $state<Preferences>(load());
for (const key of explicit) userValues.set(key, preferences[key]);

// eslint-disable-next-line svelte/prefer-svelte-reactivity -- read only when switching accounts
const sharedValues = new Map(
  [...userValues].filter(([key]) => ACCOUNT_STORED_PREFERENCES.has(key))
);
let activeAccount: string | null = null;

export function lastSettingsAccount(): string | null {
  return readText(LAST_ACCOUNT_KEY);
}

export function accountPreferencesSettled(accountId: string): boolean {
  return 'schema' in (storedAccounts()[accountId] ?? {});
}

const PRESENCE_KEYS: ReadonlySet<keyof Preferences> = new Set([
  'presence',
  'presenceStatusMessage',
]);

function hasOtherAccount(accountId: string | null): boolean {
  return Object.keys(storedAccounts()).some((id) => id !== accountId);
}

function storedAccounts(): Record<string, Record<string, unknown>> {
  return (read(ACCOUNT_STORAGE_KEY) ?? {}) as Record<string, Record<string, unknown>>;
}

export function selectPreferenceAccount(
  accountId: string | null,
  seed?: Partial<Preferences>
): void {
  if (accountId === activeAccount) return;
  activeAccount = accountId;
  if (accountId === null) removeLocalValue(LAST_ACCOUNT_KEY);
  else writeText(LAST_ACCOUNT_KEY, accountId);
  const stored = accountId === null ? undefined : storedAccounts()[accountId];
  loadSelection(accountId === null ? read(STORAGE_KEY)?.zobelSync : stored?.zobelSync);
  const settled = stored !== undefined && 'schema' in stored;
  const own = stored && migrateSettings(stored, stored.schema);
  const values = own ? sanitize(own, DEFAULTS) : null;
  for (const key of ACCOUNT_STORED_PREFERENCES) {
    let value: unknown;
    if (own && key in own) value = values?.[key];
    // Versions before selective sync kept these choices in the device store.
    else if (OPTIONAL_SYNC_KEYS.has(key)) value = sharedValues.get(key);
    else if (settled) value = undefined;
    else if (seed && !NON_SYNCABLE_KEYS.has(key)) value = seed[key];
    else if (PRESENCE_KEYS.has(key) && hasOtherAccount(accountId)) value = undefined;
    else value = sharedValues.get(key);
    if (value === undefined) {
      userValues.delete(key);
      explicit.delete(key);
    } else {
      userValues.set(key, value);
      explicit.add(key);
    }
  }
  resolvePolicy();
  if (accountId !== null && !settled) persist();
}

export function readReceiptIsPrivate(): boolean {
  return !preferences.sendReadReceipts;
}

export function isExplicitPreference(key: keyof Preferences): boolean {
  return explicit.has(key) && !locked.has(key);
}

export function isLockedPreference(key: keyof Preferences): boolean {
  return locked.has(key);
}

// Older builds offer only these; another system start leaves their value alone.
const LEGACY_WEEK_DAYS: Partial<Record<number, LegacyWeekStart>> = {
  0: 'sunday',
  1: 'monday',
  6: 'saturday',
};

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]): void {
  if (locked.has(key)) return;
  write(key, value);
  // Older builds on the account's other devices read only the legacy keys.
  if (key === 'clockFormat') write('hour24Clock', value === '24');
  if (key === 'weekStartDay') {
    const start = value as WeekStart;
    const day = start === 'system' ? LEGACY_WEEK_DAYS[systemTimeFormat().firstDay] : start;
    if (day) write('weekStart', day);
  }
  persist();
}

function write<K extends keyof Preferences>(key: K, value: Preferences[K]): void {
  if (locked.has(key)) return;
  preferences[key] = value;
  userValues.set(key, value);
  explicit.add(key);
}

function assign<K extends keyof Preferences>(key: K, value: Preferences[K]): void {
  preferences[key] = value;
}

export function applyPreferences(
  next: Preferences,
  keys: readonly (keyof Preferences)[] = PREFERENCE_KEYS,
  source: 'local' | 'account' = 'local'
): void {
  for (const key of keys) {
    if (source === 'account' && !syncsPreference(key)) {
      if (canChooseSync(key)) accountCopies.set(key, next[key]);
      continue;
    }
    if (locked.has(key)) continue;
    userValues.set(key, next[key]);
    explicit.add(key);
  }
  resolvePolicy();
  persist();
}

const UNSET = Object.fromEntries(
  PREFERENCE_KEYS.map((key) => [key, undefined])
) as unknown as Preferences;

function validPolicy(legacy: Record<string, unknown>): Partial<Preferences> {
  const raw = fillReplacedSettings(legacy);
  return Object.fromEntries(
    Object.entries<unknown>(sanitize(raw, UNSET)).filter(
      ([key, value]) => key in raw && value !== undefined
    )
  );
}

export function applyDeploymentDefaults(raw: Record<string, unknown>): void {
  deploymentDefaults = validPolicy(raw);
  resolvePolicy();
}

export function applyDeploymentLocks(raw: Record<string, unknown>): void {
  deploymentLocks = validPolicy(raw);
  resolvePolicy();
}

// Keep remote settings out of stored user preferences.
export function applyAccountPreferences(
  defaults: Record<string, unknown>,
  locks: Record<string, unknown>
): void {
  const supported = (raw: Record<string, unknown>) =>
    validPolicy(
      Object.fromEntries(
        ACCOUNT_PREFERENCES.filter((key) => key in raw).map((key) => [key, raw[key]])
      )
    );
  accountDefaults = supported(defaults);
  const nextLocks = supported(locks);
  if (nextLocks.sendReadReceipts === false) nextLocks.hideReadReceipts = true;
  accountLocks = nextLocks;
  resolvePolicy();
}

export function accountDisablesReadReceipts(): boolean {
  return accountLocks.sendReadReceipts === false && !preferences.sendReadReceipts;
}

function resolvePolicy(): void {
  for (const key of PREFERENCE_KEYS) {
    const value = deploymentLocks[key] ?? accountLocks[key];
    if (value !== undefined) locked.add(key);
    else locked.delete(key);
    assign(
      key,
      (value ??
        userValues.get(key) ??
        accountDefaults[key] ??
        deploymentDefaults[key] ??
        DEFAULTS[key]) as Preferences[typeof key]
    );
  }
}

function persist(): void {
  untrack(() => {
    const stored: Record<string, unknown> = { schema: SETTINGS_SCHEMA };
    const own: Record<string, unknown> = { schema: SETTINGS_SCHEMA };
    if (syncExceptions.size || accountCopies.size) {
      const target = activeAccount === null ? stored : own;
      target.zobelSync = {
        exceptions: [...syncExceptions],
        copies: Object.fromEntries(accountCopies),
      };
    }
    for (const key of explicit) {
      if (activeAccount !== null && ACCOUNT_STORED_PREFERENCES.has(key))
        own[key] = userValues.get(key);
      else stored[key] = userValues.get(key);
    }
    if (activeAccount === null) {
      for (const key of ACCOUNT_STORED_PREFERENCES) {
        if (explicit.has(key)) sharedValues.set(key, userValues.get(key));
      }
    } else {
      for (const [key, value] of sharedValues) stored[key] = value;
      writeJson(
        ACCOUNT_STORAGE_KEY,
        { ...storedAccounts(), [activeAccount]: own },
        '[sable settings] account preferences not persisted'
      );
    }
    writeJson(STORAGE_KEY, stored, '[sable settings] preferences not persisted');
  });
}

selectPreferenceAccount(lastSettingsAccount());
