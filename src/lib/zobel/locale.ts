/**
 * Interface text that only Zobel has. It lives here instead of in `src/locales`, so those
 * files stay identical to Sable's and its translation updates merge without conflicts.
 * A language without its own file falls back to English.
 */
import de from './locales/de.json';
import deGaps from './locales/de-gaps.json';
import en from './locales/en.json';

import { useAppNameInLocale } from './app-name-in-locale.js';

type Tree = Record<string, unknown>;

const OWN_STRINGS: Record<string, Tree> = { de, en };

/**
 * Sable's text that its translation into a language lacks, where Zobel shows it often enough to
 * stand out in English: the first screen. Only filled in where Sable has nothing, so Sable's own
 * translation wins as soon as it has one (and `locale.test.ts` then asks for the gap to go).
 */
export const GAPS: Partial<Record<string, Tree>> = { de: deGaps };

function isTree(value: unknown): value is Tree {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `bundle` with what `gaps` has and it lacks, at any depth. */
export function fillGaps(bundle: Tree, gaps: Tree): Tree {
  const filled: Tree = { ...bundle };
  for (const [key, value] of Object.entries(gaps)) {
    const own = filled[key];
    if (own === undefined) filled[key] = value;
    else if (isTree(own) && isTree(value)) filled[key] = fillGaps(own, value);
  }
  return filled;
}

/** Returns a language bundle of Sable's as Zobel shows it. */
export function zobelLocale<T extends Tree>(code: string, bundle: T): T {
  const gaps = GAPS[code];
  const filled = gaps ? (fillGaps(bundle, gaps) as T) : bundle;
  return { ...useAppNameInLocale(filled), ...OWN_STRINGS[code] };
}
