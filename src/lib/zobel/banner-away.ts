import type { Attachment } from 'svelte/attachments';

import { motionOn } from './motion/on.js';

import './banner-away.css';

/**
 * A space's banner scrolls away with the list below it instead of standing still above it,
 * so the list gets the whole height back; the list's title stays at the top. Attach it to the
 * list's scroller (`.room-nav-content`), whose `.room-nav-top` above it holds the banner.
 *
 * The banner is laid over the start of the list, which leaves room for it at its top
 * (`--zobel-banner-room`); `banner-away.css` then moves it with the list's scrolling as a scroll
 * timeline, so it moves in the same frame as the list. Here only the sizes are measured.
 * Only while Zobel's motion is on; otherwise, and without a banner, the list is Sable's.
 */
export const bannerAway: Attachment<HTMLElement> = (scroller) => {
  const parent = scroller.parentElement;
  const above = scroller.previousElementSibling;
  if (!parent?.classList.contains('room-nav') || !(above instanceof HTMLElement)) return;
  if (!above.classList.contains('room-nav-top')) return;
  const nav: HTMLElement = parent;
  const top: HTMLElement = above;

  let banner: HTMLElement | null = null;
  let header: HTMLElement | null = null;
  const sizes = new ResizeObserver(() => {
    measure();
  });

  function off(): void {
    delete nav.dataset.zobelBannerAway;
    nav.style.removeProperty('--zobel-banner-room');
    nav.style.removeProperty('--zobel-banner-travel');
  }

  function measure(): void {
    const nextBanner = top.querySelector<HTMLElement>(':scope > .room-banner');
    const nextHeader = top.querySelector<HTMLElement>(':scope > .room-nav-header');
    if (nextBanner !== banner || nextHeader !== header) {
      sizes.disconnect();
      banner = nextBanner;
      header = nextHeader;
      if (banner) sizes.observe(banner);
      if (header) sizes.observe(header);
    }
    if (!banner || !motionOn()) {
      off();
      return;
    }
    const room = banner.getBoundingClientRect().height;
    const kept = header?.getBoundingClientRect().height ?? 0;
    if (room <= kept) {
      off();
      return;
    }
    nav.style.setProperty('--zobel-banner-room', `${room.toFixed(2)}px`);
    nav.style.setProperty('--zobel-banner-travel', `${(room - kept).toFixed(2)}px`);
    nav.dataset.zobelBannerAway = '';
  }

  // The banner comes and goes with the list that is shown, and with the setting.
  const changes = new MutationObserver(measure);
  changes.observe(top, { childList: true });
  const settings = new MutationObserver(measure);
  settings.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-zobel-motion', 'data-reduced-motion'],
  });
  measure();

  return () => {
    changes.disconnect();
    settings.disconnect();
    sizes.disconnect();
    off();
  };
};
