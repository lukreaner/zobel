/** Which languages the device can translate, and their downloads. */
import { SvelteMap } from 'svelte/reactivity';

import {
  downloadDirections,
  fetchCatalogue,
  installedDirections,
  removeDirection,
  type Direction,
} from './models.js';

const installed = new SvelteMap<string, Direction>();
export const deviceModels = $state({
  /** Read from storage at least once. */
  known: false,
  downloading: false,
  percent: 0,
  failed: false,
});
let controller: AbortController | undefined;

export async function refreshInstalled(): Promise<void> {
  try {
    const directions = await installedDirections();
    installed.clear();
    for (const direction of directions) installed.set(direction.key, direction);
  } catch (error) {
    console.warn('[zobel ai] the language models could not be read', error);
  }
  deviceModels.known = true;
}

export function installedList(): Direction[] {
  return [...installed.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export async function missingFrom(route: readonly string[]): Promise<string[]> {
  if (!deviceModels.known) await refreshInstalled();
  return route.filter((key) => !installed.has(key));
}

/** What the missing directions weigh, in bytes; null where the catalogue has no such language. */
export async function sizeOf(keys: readonly string[]): Promise<number | null> {
  const catalogue = await fetchCatalogue();
  let total = 0;
  for (const key of keys) {
    const direction = catalogue.get(key);
    if (!direction) return null;
    total += direction.size;
  }
  return total;
}

/** Downloads directions one batch at a time. True once they are all there. */
export async function downloadLanguages(keys: readonly string[]): Promise<boolean> {
  if (deviceModels.downloading) return false;
  controller = new AbortController();
  const { signal } = controller;
  Object.assign(deviceModels, { downloading: true, percent: 0, failed: false });
  try {
    const catalogue = await fetchCatalogue();
    const wanted = keys.flatMap((key) => catalogue.get(key) ?? []);
    if (wanted.length !== keys.length) throw new Error('Language not in the catalogue');
    await downloadDirections(wanted, signal, (percent) => {
      deviceModels.percent = percent;
    });
    return true;
  } catch (error) {
    if (!signal.aborted) {
      deviceModels.failed = true;
      console.warn('[zobel ai] a language model could not be downloaded', error);
    }
    return false;
  } finally {
    deviceModels.downloading = false;
    await refreshInstalled();
  }
}

export function cancelDownload(): void {
  controller?.abort();
}

export async function forgetLanguage(key: string): Promise<void> {
  await removeDirection(key);
  await refreshInstalled();
}
