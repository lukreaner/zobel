/**
 * What the bot pages keep: bots added by hand, by their Matrix ID, and the last known login of
 * each bot, so the list can say who is logged in before a bot is opened. Kept on this device.
 */
import { SvelteMap } from 'svelte/reactivity';

import { readJson, writeJson } from '#lib/platform/local-json.js';

import type { LoginState } from './replies.js';

const MANUAL_KEY = 'zobel.bots.manual';

function parseManual(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string' && isUserId(entry))
    : [];
}

/** Whether a text is a Matrix user ID. */
export function isUserId(text: string): boolean {
  return /^@[^:\s]+:[^\s]+$/.test(text.trim());
}

let manual = $state.raw(readJson(MANUAL_KEY, parseManual, []));

export function manualBots(): readonly string[] {
  return manual;
}

export function addManualBot(userId: string): void {
  const id = userId.trim();
  if (!isUserId(id) || manual.includes(id)) return;
  manual = [...manual, id];
  writeJson(MANUAL_KEY, manual, '[zobel bots] the bot was not stored');
}

export function removeManualBot(userId: string): void {
  manual = manual.filter((entry) => entry !== userId);
  writeJson(MANUAL_KEY, manual, '[zobel bots] the bot was not stored');
}

export interface KnownLogin {
  checkedAt?: number;
  accountId?: string;
  state: LoginState;
  /** Who is logged in, as the bot names them. */
  detail: string | null;
}

const logins = new SvelteMap<string, KnownLogin>();

export function knownLogin(userId: string): KnownLogin | undefined {
  return logins.get(userId);
}

export function rememberLogin(userId: string, login: KnownLogin): void {
  logins.set(userId, login);
}
