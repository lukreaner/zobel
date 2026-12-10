import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

import './scroll-banner.css';

/**
 * A banner swiped away across, carried by the browser as a scroll that snaps (Appearance →
 * "Native animations"), as the chat over the list is (`scroll-drawer.svelte.ts`). The banner lies
 * between two empty pages; the browser follows the finger, and once the scroll rests on an empty
 * page the banner is gone to that side. A swipe up stays the banner's own.
 */

export interface SwipeAwayOptions {
  /** Only the banner in front can be swiped; it is set in the middle as it comes to the front. */
  active: boolean;
  leave: (side: 'left' | 'right') => void;
}

const NEAR = 2;

export function swipeAway(options: SwipeAwayOptions): Attachment<HTMLElement> {
  return (scroller) => {
    if (!options.active) return;
    const card = (): HTMLElement | null => scroller.querySelector(':scope > .banner');
    const center = (): void => {
      const banner = card();
      if (!banner) return;
      scroller.scrollLeft = banner.offsetLeft - (scroller.clientWidth - banner.offsetWidth) / 2;
    };
    let touching = false;
    let gone = false;
    center();
    const watch = new ResizeObserver(() => {
      if (!touching && !gone) center();
    });
    watch.observe(scroller);
    const offs = [
      on(
        scroller,
        'touchstart',
        () => {
          touching = true;
        },
        { passive: true }
      ),
      on(
        scroller,
        'touchend',
        (event) => {
          if (event.touches.length === 0) touching = false;
        },
        { passive: true }
      ),
      on(scroller, 'scrollend', () => {
        const banner = card();
        if (touching || gone || !banner || !options.active) return;
        const place = banner.offsetLeft - (scroller.clientWidth - banner.offsetWidth) / 2;
        const away = scroller.scrollLeft - place;
        if (Math.abs(away) < NEAR) return;
        if (Math.abs(away) < scroller.clientWidth / 2) {
          center();
          return;
        }
        gone = true;
        // Scrolled toward the end, the banner went toward the start.
        options.leave(away > 0 ? 'left' : 'right');
      }),
    ];
    return () => {
      watch.disconnect();
      for (const off of offs) off();
    };
  };
}
