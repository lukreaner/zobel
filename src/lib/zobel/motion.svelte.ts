import { afterNavigate, beforeNavigate } from '$app/navigation';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { afterNextPaint } from '#lib/ui/after-paint.js';

import { watchDrawer } from './drawer-motion.js';
import './motion.css';
import { endChatLeave, listenForTaps } from './tap-feedback.js';

/** The pages behind the phone's bottom bar, apart from the chats themselves. */
const TAB_PAGES = ['/navigate', '/inbox', '/bookmarks', '/profile', '/alerts'];

export function isTabPage(pathname: string): boolean {
  return TAB_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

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

  // Going from a tab back to the chats lands on the list with the last chat still behind it.
  // Sable slides that chat away under the tab page as it fades, three things moving at once.
  // The list is simply there instead, and the fade between tabs is the only motion.
  let settle: (() => void) | undefined;
  beforeNavigate(({ from, to }) => {
    if (!from || !to || !isTabPage(from.url.pathname) || isTabPage(to.url.pathname)) return;
    settle?.();
    document.documentElement.dataset.zobelJump = '';
  });
  afterNavigate(() => {
    // The chat that was faded out for this change is gone, or has to show again.
    endChatLeave();
    if (document.documentElement.dataset.zobelJump === undefined) return;
    settle?.();
    settle = afterNextPaint(() => {
      delete document.documentElement.dataset.zobelJump;
      settle = undefined;
    });
  });
}
