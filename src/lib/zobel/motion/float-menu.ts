import { preferences } from '#lib/settings/preferences.svelte.js';

import { motionTracking } from './tracking.svelte.js';

/**
 * Whether a menu on a phone opens where the finger is, growing out of what was touched, instead
 * of as a sheet from the bottom edge. Sable's `ActionMenu.svelte` asks; `motion.css` gives the
 * floating menu rows a finger can hit and the way it grows. Part of Zobel's motion (Appearance →
 * Motion), so turning that off brings Sable's sheets back.
 */
export function menusFloat(): boolean {
  return motionTracking.started && preferences.zobelMotion;
}
