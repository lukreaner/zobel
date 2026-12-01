/**
 * When the welcome (`ZobelWelcome.svelte`) shows: once on each device, the first time the signed-in
 * app is ready after Sable's own setup, and again whenever someone asks for it on Settings →
 * "New in Zobel". Raise `WELCOME_VERSION` when the welcome gains a step everyone should see.
 */
import { readText, writeText } from '#lib/platform/local-json.js';

export const WELCOME_KEY = 'zobel.welcome';
export const WELCOME_VERSION = '1';

export const welcome = $state({ open: false });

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
}
