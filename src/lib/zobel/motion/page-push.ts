import type { OnNavigate } from '$app/navigation';

import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';

import { motionOn } from './on.js';

/** Pages that lie on top of the app on a phone: they come in from the side and leave there. */
const ON_TOP = /^\/settings(?:\/|$)/;

/**
 * On a phone the settings are a page of their own, so the page they are opened from is gone the
 * moment they start to come in, and they slid in over nothing. Here the browser keeps a picture
 * of the old page under the new one for the length of the move (a view transition), which
 * `motion.css` runs according to `data-zobel-push`: `in` when such a page arrives, `out` when it
 * leaves. For SvelteKit's `onNavigate`.
 */
export function pagePush(navigation: OnNavigate): Promise<void> | undefined {
  if (!motionOn() || matchesAppLayout() || !('startViewTransition' in document)) return undefined;
  const from = ON_TOP.test(navigation.from?.url.pathname ?? '');
  const to = ON_TOP.test(navigation.to?.url.pathname ?? '');
  if (from === to) return undefined;
  const root = document.documentElement;
  return new Promise((resolve) => {
    root.dataset.zobelPush = to ? 'in' : 'out';
    const transition = document.startViewTransition(async () => {
      resolve();
      await navigation.complete;
    });
    const done = (): void => {
      delete root.dataset.zobelPush;
    };
    void transition.finished.then(done, done);
  });
}
