import { preferences } from '#lib/settings/preferences.svelte.js';

import { watchDrawer } from './drawer-motion.js';
import './motion.css';
import { listenForTaps } from './tap-feedback.js';

/**
 * Marks the page while Zobel's motion is on (Appearance → Motion), which `motion.css` styles, and
 * starts the listeners that go with it. Call it while a component inside the signed-in app starts.
 */
export function trackMotion(): void {
  $effect(() => {
    document.documentElement.dataset.zobelMotion = preferences.zobelMotion ? 'on' : 'off';
  });
  $effect(() => {
    if (!preferences.zobelMotion) return;
    const stop = [watchDrawer(), listenForTaps()];
    return () => {
      for (const off of stop) off();
    };
  });
}
