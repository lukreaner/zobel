import type { Attachment } from 'svelte/attachments';

import { preferences } from '#lib/settings/preferences.svelte.js';

import { SPRINGS, springPlan } from './spring.js';

import './scroll-sheet.css';

/**
 * A sheet from below, carried by the browser as a scroll that snaps (Appearance → "Native
 * animations"), as the chat over the list is (`scroll-drawer.svelte.ts`).
 *
 * The dialog that holds the sheet is a scroll across the whole screen: an empty page first, and
 * the sheet after it. Scrolled to the end, the sheet sits on the bottom edge; scrolled to the
 * start, it is below it. A finger that pulls the sheet down is followed by the browser itself, and
 * a list in the sheet that is at its top hands the pull on to it, as on iOS. The page behind
 * darkens with the scroll in the stylesheet (`scroll-sheet.css`). Once the scroll rests at the
 * start, the sheet is closed. Coming and going without a finger, the scroll goes to its goal at
 * once and the sheet is drawn sliding there by the compositor, on Zobel's spring.
 */

/**
 * Whether sheets are scrolls: the test is on, with Zobel's motion, on a screen that is touched.
 * A mouse wheel would hand a list's scroll on to the sheet as well, and move it.
 */
export function scrollSheetsActive(): boolean {
  return (
    preferences.scrollSwipe &&
    preferences.zobelMotion &&
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
  );
}

export interface ScrollSheetOptions {
  /** The sheet was pulled or sent below the edge, and closes. */
  leave: () => void;
}

const NEAR = 2;
const REST_MS = 160;

class ScrollSheet {
  readonly #scroller: HTMLElement;
  readonly #card: HTMLElement;
  readonly #options: ScrollSheetOptions;
  #touching = false;
  #following = false;
  #left = false;
  /** Only a sheet that was up, and was moved since, can be taken for one pulled away. */
  #moved = false;
  #glide: Animation[] | undefined;
  #restTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #stop: (() => void)[] = [];

  constructor(scroller: HTMLElement, card: HTMLElement, options: ScrollSheetOptions) {
    this.#scroller = scroller;
    this.#card = card;
    this.#options = options;
    const listen = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void
    ): void => {
      scroller.addEventListener(type, handler, { passive: true });
      this.#stop.push(() => {
        scroller.removeEventListener(type, handler);
      });
    };
    listen('touchstart', () => {
      this.#touching = true;
      this.#moved = true;
      this.#finishGlide();
    });
    const lift = (event: TouchEvent): void => {
      if (event.touches.length === 0) this.#touching = false;
    };
    listen('touchend', lift);
    listen('touchcancel', lift);
    listen('wheel', () => {
      this.#moved = true;
    });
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
    this.#finishGlide();
    clearTimeout(this.#restTimer);
    for (const off of this.#stop) off();
  }

  /** Where the scroll shows the whole sheet: at its end. */
  get #upTop(): number {
    return Math.max(this.#scroller.scrollHeight - this.#scroller.clientHeight, 0);
  }

  get #down(): boolean {
    return this.#scroller.scrollTop < NEAR;
  }

  /** The sheet has just opened: it rises from below. */
  enter(): void {
    this.#scroller.scrollTop = 0;
    this.#glideTo(this.#upTop);
  }

  /** Sends the sheet below the edge, at `velocity` pixels a millisecond downward, and closes it. */
  dismiss(velocity = 0): void {
    if (this.#left) return;
    this.#moved = true;
    this.#following = false;
    this.#glideTo(0, velocity);
  }

  /** A mouse holds the sheet's grip `delta` pixels below where it took it. */
  follow(delta: number): void {
    if (!this.#following) {
      this.#following = true;
      this.#finishGlide();
      this.#scroller.style.scrollSnapType = 'none';
    }
    this.#scroller.scrollTop = this.#upTop - Math.max(delta, 0);
  }

  /** The mouse let go, and the sheet stays. */
  settle(velocity = 0): void {
    this.#following = false;
    this.#glideTo(this.#upTop, -velocity);
  }

  #atRest(): void {
    if (this.#touching || this.#following || this.#glide !== undefined || this.#left) return;
    this.#scroller.style.removeProperty('scroll-snap-type');
    if (!this.#moved || !this.#down) return;
    this.#left = true;
    this.#scroller.dataset.zobelLeft = '';
    this.#options.leave();
  }

  /**
   * Glides to `top` in the compositor: the scroll is there at once, and the sheet and the shade
   * behind it are drawn sliding there on Zobel's spring. Snapping waits for the end, since Chrome
   * snaps to where an element is drawn.
   */
  #glideTo(top: number, velocity = 0): void {
    this.#finishGlide();
    const scroller = this.#scroller;
    const from = scroller.scrollTop;
    const distance = top - from;
    scroller.style.scrollSnapType = 'none';
    scroller.scrollTop = top;
    const still = document.documentElement.dataset.reducedMotion === 'on';
    if (Math.abs(distance) < NEAR || still) {
      this.#atRest();
      return;
    }
    const plan = springPlan(SPRINGS.surface, Math.abs(distance), Math.abs(velocity));
    const timing: KeyframeAnimationOptions = {
      duration: Math.max(plan.durationMs, 1),
      easing: plan.easing,
    };
    const range = Math.max(this.#upTop, 1);
    const shade = (place: number): number => Math.min(Math.max(place / range, 0), 1);
    const animations = [
      this.#card.animate([{ translate: `0 ${String(distance)}px` }, { translate: '0 0' }], timing),
      scroller.animate([{ opacity: shade(from) }, { opacity: shade(top) }], {
        ...timing,
        pseudoElement: '::before',
      }),
    ];
    this.#glide = animations;
    void animations[0].finished.then(
      () => {
        if (this.#glide !== animations) return;
        this.#glide = undefined;
        this.#atRest();
      },
      () => undefined
    );
  }

  #finishGlide(): void {
    const glide = this.#glide;
    if (glide === undefined) return;
    this.#glide = undefined;
    for (const animation of glide) animation.cancel();
    if (!this.#following) this.#scroller.style.removeProperty('scroll-snap-type');
  }
}

/**
 * Makes the dialog around `card` a scroll that carries it (`BottomSheet.svelte`); `ready` hands
 * the sheet on, for the grip and the area above the sheet.
 */
export function scrollSheet(
  options: ScrollSheetOptions,
  ready: (sheet: ScrollSheet | null) => void
): Attachment<HTMLElement> {
  return (card) => {
    const scroller = card.parentElement;
    if (!scroller) return;
    const sheet = new ScrollSheet(scroller, card, options);
    ready(sheet);
    sheet.enter();
    return () => {
      sheet.stop();
      ready(null);
    };
  };
}

export type { ScrollSheet };
