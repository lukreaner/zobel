import { afterNavigate, beforeNavigate, onNavigate } from '$app/navigation';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { afterNextPaint } from '#lib/ui/after-paint.js';
import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';
import { galleryEventId } from '#lib/ui/media/media-items.js';
import { mediaViewerState } from '#lib/ui/media/media-viewer-state.svelte.js';
import { tabOf } from '#lib/ui/tab-transition.js';

import { watchDrawer } from './drawer-motion.js';
import './motion.css';
import { followBackGesture } from './motion/back-gesture.js';
import { rideKeyboard } from './motion/keyboard-ride.js';
import { pagePush } from './motion/page-push.js';
import { tabArrived } from './motion/tab-switch.js';
import { motionTracking } from './motion/tracking.svelte.js';
import { watchViewer } from './motion/viewer-motion.js';
import { springProperties } from './motion/spring.js';
import { watchPressPoint } from './motion/press-point.js';
import { endChatLeave, listenForTaps } from './tap-feedback.js';

/** The pages behind the phone's bottom bar, apart from the chats themselves. */
const TAB_PAGES = ['/navigate', '/inbox', '/bookmarks', '/profile', '/alerts', '/bots'];

export function isTabPage(pathname: string): boolean {
  return TAB_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

/**
 * Marks the page while Zobel's motion is on (Appearance → Motion), which `motion.css` styles, and
 * starts the listeners that go with it. Call it while a component inside the signed-in app starts.
 */
export function trackMotion(): void {
  motionTracking.start();
  $effect(() => watchPressPoint());
  $effect(() => {
    document.documentElement.dataset.zobelMotion = preferences.zobelMotion ? 'on' : 'off';
  });
  // `rideKeyboard()` watches this, to tell the app when the setting changes.
  $effect(() => {
    document.documentElement.dataset.zobelKeyboard = preferences.keyboardMotion ? 'on' : 'off';
  });
  for (const [name, value] of Object.entries(springProperties()))
    document.documentElement.style.setProperty(name, value);
  // The message whose picture the viewer shows, kept for when the viewer has just closed.
  let viewerEvent: string | null = null;
  $effect(() => {
    const shown = mediaViewerState.eventId;
    if (shown) viewerEvent = galleryEventId(shown);
  });
  $effect(() => {
    if (!preferences.zobelMotion) return;
    const stop = [
      watchDrawer(),
      listenForTaps(),
      rideKeyboard(() => preferences.keyboardMotion),
      followBackGesture(),
      watchViewer(() => viewerEvent),
    ];
    return () => {
      for (const off of stop) off();
    };
  });

  onNavigate(pagePush);

  // Going from a tab back to the chats lands on the list with the last chat still behind it.
  // Sable slides that chat away under the tab page as it fades, three things moving at once.
  // The list is simply there instead, and the fade between tabs is the only motion.
  let settle: (() => void) | undefined;
  beforeNavigate(({ from, to }) => {
    if (!from || !to || !isTabPage(from.url.pathname) || isTabPage(to.url.pathname)) return;
    settle?.();
    document.documentElement.dataset.zobelJump = '';
  });
  afterNavigate(({ from, to }) => {
    // The chat that was faded out for this change is gone, or has to show again.
    endChatLeave();
    const left = from ? tabOf(from.url.pathname) : -1;
    const arrived = to ? tabOf(to.url.pathname) : -1;
    if (left !== -1 && arrived !== -1 && left !== arrived && !matchesAppLayout())
      tabArrived(arrived);
    if (document.documentElement.dataset.zobelJump === undefined) return;
    settle?.();
    settle = afterNextPaint(() => {
      delete document.documentElement.dataset.zobelJump;
      settle = undefined;
    });
  });
}
