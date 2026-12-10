import { page } from '$app/state';

import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';

/**
 * A thread tapped in the chat list of a phone opens over that list, its chat taken along
 * underneath. Sable goes back from it in two steps: first to the chat, then to the list. As in a
 * native app, Zobel goes back the way the thread came, to the list at once: the chat leaves with
 * the thread on it, by the back gesture as by a swipe, and the thread closes under the list.
 *
 * True while such a thread is open. `revealMobileRoom` (room-navigation.ts) marks the history
 * entry of a thread opened from the list; a thread opened in the chat itself has no `?thread`.
 */
export function threadOverList(): boolean {
  if (typeof document === 'undefined' || matchesAppLayout()) return false;
  return page.state.zobelThreadOverList === true && page.url.searchParams.has('thread');
}
