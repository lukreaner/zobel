/**
 * Zobel: remembers which emotes a message's HTML holds.
 *
 * Sable works out the actions of a message (`message-action-controller.svelte.ts`) whenever
 * anything they depend on changes, for every message whose reactions are shown and for the one
 * under the pointer, and each time it parsed the message's HTML with a `DOMParser` to find
 * emotes that could be saved (`steal-emotes.ts`). In a Mac user's recording that parsing alone
 * took a few hundred milliseconds per hover. The emotes of a given HTML never change, so this
 * keeps the answer for the most recent messages.
 */
const KEPT = 500;

const cache = new Map<string, readonly unknown[]>();

/** `find(html)`, from the cache when the same HTML was looked at before. Each call gets copies. */
export function cachedByHtml<T extends object>(html: string, find: (html: string) => T[]): T[] {
  let found = cache.get(html) as readonly T[] | undefined;
  if (found === undefined) {
    found = find(html);
    cache.set(html, found);
    if (cache.size > KEPT) cache.delete(cache.keys().next().value as string);
  } else {
    // Most recently used last, so the oldest goes first.
    cache.delete(html);
    cache.set(html, found);
  }
  return found.map((item) => JSON.parse(JSON.stringify(item)) as T);
}

/** For tests. */
export function clearEmoteCandidatesCache(): void {
  cache.clear();
}
