/**
 * When the welcome (`ZobelWelcome.svelte`) shows: once on each device, the first time the signed-in
 * app is ready after Sable's own setup, and again whenever someone asks for it on Settings →
 * "New in Zobel". Raise `WELCOME_VERSION` when the welcome gains a step everyone should see.
 */
import { readText, writeText } from '#lib/platform/local-json.js';

export const WELCOME_KEY = 'zobel.welcome';
export const WELCOME_VERSION = '1';

export const welcome = $state({ open: false });

/** The version this device last started, written when the welcome or the update notes close. */
export const LAST_VERSION_KEY = 'zobel.lastVersion';

export const RELEASE = /^\d+\.\d+\.\d+$/;

/** This build's version, or `null` for a development build. */
export function currentVersion(): string | null {
  const version: unknown = import.meta.env.VITE_APP_VERSION;
  return typeof version === 'string' && RELEASE.test(version) ? version : null;
}

/** Remembers `version` as seen, so the update notes (`update-notes.svelte.ts`) stay closed. */
export function rememberVersion(version: string | null = currentVersion()): void {
  if (version !== null) writeText(LAST_VERSION_KEY, version);
}

/** Whether this device has not seen the current welcome yet. */
export function welcomeDue(): boolean {
  return readText(WELCOME_KEY) !== WELCOME_VERSION;
}

/** Opens the welcome if it is due. */
export function welcomeIfDue(): void {
  if (welcomeDue()) welcome.open = true;
}

export function showWelcome(): void {
  welcome.open = true;
}

/** Closes the welcome; it will not open by itself again. */
export function finishWelcome(): void {
  welcome.open = false;
  writeText(WELCOME_KEY, WELCOME_VERSION);
  // The welcome shows what this version has, so its update notes would say it again.
  rememberVersion();
}
