/**
 * What "Hide what bridges write themselves" leaves out stays readable: the open chat shows a
 * small note above the message field while its bridge's bot has written something new, which
 * opens to show it (`HiddenBridgeNotes.svelte`). Here is what counts as new: hidden messages
 * after the last time the reader said "OK" in that chat, or of the last day in a chat where
 * they never did (a bridge's error usually arrives as a notification before the chat is
 * opened). Kept on this device.
 */
import { SvelteMap } from 'svelte/reactivity';

import type { TimelineItemView } from '#src/generated/protocol';
import { readJson, writeJson } from '#lib/platform/local-json.js';

import { fromBridgeBot } from './bridge-bots.svelte.js';

const STORAGE_KEY = 'zobel.bridgeNotesSeen';
const DAY_MS = 24 * 60 * 60 * 1000;
/** How many hidden messages the note shows at most, the newest. */
export const NOTES_SHOWN = 20;

function parseSeen(value: unknown): Record<string, number> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
  );
}

const seen = new SvelteMap<string, number>(Object.entries(readJson(STORAGE_KEY, parseSeen, {})));

/** The messages of the open chat that its bridge's bot wrote and the timeline leaves out. */
export function hiddenBridgeMessages(items: readonly TimelineItemView[]): TimelineItemView[] {
  return items
    .filter((item) => item.row === 'message' && item.event_id !== null && fromBridgeBot(item))
    .slice(-NOTES_SHOWN);
}

/** Of those, the ones the reader has not seen yet. */
export function newBridgeNotes(
  roomId: string,
  hidden: readonly TimelineItemView[],
  now = Date.now()
): TimelineItemView[] {
  const since = seen.get(roomId) ?? now - DAY_MS;
  return hidden.filter((item) => item.timestamp > since);
}

/** The reader has read them: the note stays away until the bot writes again. */
export function markBridgeNotesSeen(roomId: string, until: number): void {
  seen.set(roomId, until);
  writeJson(STORAGE_KEY, Object.fromEntries(seen), '[zobel] bridge notes not stored');
}
