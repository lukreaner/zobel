import { preferences } from '#lib/settings/preferences.svelte.js';

/** Past this the slide starts anyway: a chat that takes longer shows up while it moves. */
export const CHAT_DRAWN_CAP_MS = 400;

/**
 * Resolves once the page that was just opened from the list has put something on the screen.
 * Sable slides the chat in at once and builds it meanwhile, so the slide brings in an empty page
 * that fills afterwards. Waiting these few frames, with the tapped row still pressed, lets the
 * slide bring the chat itself.
 */
export function chatDrawn(capMs = CHAT_DRAWN_CAP_MS): Promise<void> {
  if (!preferences.zobelMotion || typeof requestAnimationFrame !== 'function')
    return Promise.resolve();
  return new Promise((resolve) => {
    const started = performance.now();
    const look = (): void => {
      const drawn = document.querySelector('#main-content > *') !== null;
      if (drawn || performance.now() - started >= capMs) {
        // One more frame, so what was just built has been painted before it moves.
        requestAnimationFrame(() => {
          resolve();
        });
        return;
      }
      requestAnimationFrame(look);
    };
    look();
  });
}
