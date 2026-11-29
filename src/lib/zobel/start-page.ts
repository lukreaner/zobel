import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';

/**
 * Whether starting the app goes back into the chat that was open last, as Sable's setting
 * "Restore last viewed room" has it. Zobel only does that where the chat opens next to the list.
 * On a phone it would cover the list, so there the app starts with the list of chats.
 */
export function startsInLastChat(): boolean {
  return typeof window.matchMedia !== 'function' || matchesAppLayout();
}
