import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';

import { inlineSign } from '#lib/language.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

import './scroll-drawer.css';

/**
 * The swipe between the chat list and a chat on a phone, carried by the browser as a scroll
 * (Appearance → "Let the system carry the swipe between list and chat", a test).
 *
 * Sable moves the strip that holds list and chat by script: every move of the finger goes
 * through the page's script, which sets the strip's place, before the browser draws it. While
 * the app is busy (a sync, a chat being built), the strip stands still under the finger for as
 * long. Here list and chat are two pages of a scroll that snaps to either of them, and the
 * browser follows the finger itself, off the page's script, as it does when a chat scrolls. How
 * far the list is covered, its shade and its place behind the chat, follow the scroll in the
 * stylesheet (`scroll-drawer.css`), also without the script.
 *
 * The app learns where the swipe ended once the scroll has come to rest, and goes back to the
 * list or on to the chat as it does at the end of Sable's swipe. Going back by other ways (the
 * back arrow, the system's back) scrolls to where the app now is.
 */

export interface ScrollDrawerOptions {
  /** Whether the app shows the list (Sable's `mobileDrawer` state). */
  open: () => boolean;
  /** While the route changes the page is replaced, not slid. */
  instant: () => boolean;
  /** Pages that stay on one side, as the tabs do, cannot be swiped. */
  pinned: () => boolean;
  /** Shows the list or the chat, as the end of Sable's swipe does. */
  setOpen: (open: boolean) => void;
}

/** Whether the swipe is a scroll: the test is on, with Zobel's motion, on a phone. */
export function scrollSwipeActive(wideLayout: boolean): boolean {
  return preferences.scrollSwipe && preferences.zobelMotion && !wideLayout;
}

/** A place the scroll counts as having reached, in pixels. */
const NEAR = 2;

/** Without `scrollend`, the scroll is at rest once it has not moved for this long. */
const REST_MS = 160;

class ScrollDrawer {
  readonly #viewport: HTMLElement;
  readonly #options: ScrollDrawerOptions;
  #shown = false;
  #touching = false;
  /** What goes back once the list has been reached, for a "back" that started the scroll. */
  #arrive: (() => void) | null = null;
  /** The system's back gesture moves the scroll itself, and snapping would fight it. */
  #following = false;
  #restTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #stop: (() => void)[] = [];

  constructor(viewport: HTMLElement, options: ScrollDrawerOptions) {
    this.#viewport = viewport;
    this.#options = options;
    const listen = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void
    ): void => {
      viewport.addEventListener(type, handler, { passive: true });
      this.#stop.push(() => {
        viewport.removeEventListener(type, handler);
      });
    };
    listen('touchstart', () => {
      this.#touching = true;
    });
    const lift = (event: TouchEvent): void => {
      if (event.touches.length === 0) this.#touching = false;
    };
    listen('touchend', lift);
    listen('touchcancel', lift);
    if ('onscrollend' in window) {
      listen('scrollend', () => {
        this.#atRest();
      });
    } else {
      listen('scroll', () => {
        clearTimeout(this.#restTimer);
        this.#restTimer = setTimeout(() => {
          this.#atRest();
        }, REST_MS);
      });
    }
  }

  stop(): void {
    clearTimeout(this.#restTimer);
    for (const off of this.#stop) off();
    this.#viewport.style.removeProperty('scroll-snap-type');
  }

  /** Where the scroll shows the chat: a page's width toward the inline end. */
  get #chatLeft(): number {
    return inlineSign() * this.#viewport.clientWidth;
  }

  get #showsList(): boolean {
    return Math.abs(this.#viewport.scrollLeft) < NEAR;
  }

  get #showsChat(): boolean {
    return Math.abs(this.#viewport.scrollLeft - this.#chatLeft) < NEAR;
  }

  /** The app's state changed: the scroll goes there, at once the first time or for a new page. */
  show(open: boolean, instant: boolean): void {
    const first = !this.#shown;
    this.#shown = true;
    if (this.#touching || this.#following || this.#arrive) return;
    const left = open ? 0 : this.#chatLeft;
    if (Math.abs(this.#viewport.scrollLeft - left) < NEAR) return;
    this.#viewport.scrollTo({ left, behavior: first || instant ? 'instant' : 'smooth' });
  }

  /** The scroll came to rest: the app follows to where it is. */
  #atRest(): void {
    if (this.#touching || this.#following) return;
    if (this.#showsList) {
      const arrive = this.#arrive;
      this.#arrive = null;
      this.#viewport.style.removeProperty('scroll-snap-type');
      if (arrive) arrive();
      else if (!this.#options.open()) this.#options.setOpen(true);
    } else if (this.#showsChat) {
      this.#arrive = null;
      this.#viewport.style.removeProperty('scroll-snap-type');
      if (this.#options.open()) this.#options.setOpen(false);
    }
  }

  /** Whether the chat covers the list now, so that going back slides. */
  get coversList(): boolean {
    return !this.#options.open() && !this.#options.pinned() && !this.#showsList;
  }

  /** Scrolls to the list, and `go` goes back once it is there. */
  toList(go: () => void): void {
    this.#arrive = go;
    this.#following = false;
    this.#viewport.scrollTo({ left: 0, behavior: 'smooth' });
  }

  /** The system's back gesture starts: the scroll follows it instead of the finger. */
  beginFollow(): void {
    this.#following = true;
    // Snapping would pull each place set here back to a page.
    this.#viewport.style.scrollSnapType = 'none';
  }

  /** Where the gesture is: this far from the chat toward the list, in pixels. */
  follow(distance: number): void {
    const width = this.#viewport.clientWidth;
    const moved = Math.min(Math.max(distance, 0), width);
    this.#viewport.scrollLeft = inlineSign() * (width - moved);
  }

  /** The gesture was taken back: the chat stays. */
  cancelFollow(): void {
    this.#following = false;
    this.#viewport.scrollTo({ left: this.#chatLeft, behavior: 'smooth' });
  }
}

let current: ScrollDrawer | null = null;

/** The scroll on the phone's strip while it is one, for the back gesture and the back arrow. */
export function scrollDrawer(): ScrollDrawer | null {
  return current;
}

/** Makes Sable's strip of list and chat a scroll that snaps (`MobileNavDrawer.svelte`). */
export function scrollSwipe(options: ScrollDrawerOptions): Attachment<HTMLElement> {
  return (viewport) => {
    const root = document.documentElement;
    root.dataset.zobelScrollSwipe = 'on';
    const drawer = new ScrollDrawer(viewport, options);
    current = drawer;
    $effect(() => {
      const open = options.open();
      drawer.show(
        open,
        untrack(() => options.instant())
      );
    });
    $effect(() => {
      viewport.toggleAttribute('data-zobel-pinned', options.pinned());
    });
    return () => {
      drawer.stop();
      if (current === drawer) current = null;
      delete root.dataset.zobelScrollSwipe;
      viewport.removeAttribute('data-zobel-pinned');
    };
  };
}
