import type { OnNavigate } from '$app/navigation';

import { tabOf } from '#lib/zobel/mobile-navigation.js';
import { tabsSwitchAtOnce } from '#lib/zobel/motion/tab-switch.js';

import { shouldReduceMotion } from './motion.js';

/** Fades the page through when the phone's bottom bar changes tab. Room changes keep the drawer's motion. */
export function tabTransition(navigation: OnNavigate, phone: boolean): Promise<void> | void {
  if (!phone || shouldReduceMotion() || !('startViewTransition' in document)) return;
  // Zobel: the tab is there at once, see `tab-switch.ts`.
  if (tabsSwitchAtOnce()) return;
  const from = tabOf(navigation.from?.url.pathname ?? '');
  const to = tabOf(navigation.to?.url.pathname ?? '');
  if (from === -1 || to === -1 || from === to) return;

  return new Promise((resolve) => {
    document.startViewTransition(async () => {
      resolve();
      await navigation.complete;
    });
  });
}
