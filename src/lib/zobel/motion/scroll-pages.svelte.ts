import type { Attachment } from 'svelte/attachments';

import { inlineSign } from '#lib/language.svelte.js';

import { SPRINGS, springPlan } from './spring.js';

import './scroll-pages.css';

/**
 * A page over another, as a thread over its chat, carried by the browser as a scroll that snaps
 * (Appearance → "Native animations"), as the chat over the list is (`scroll-drawer.svelte.ts`).
 *
 * The element that holds both pages scrolls between them: the page behind at the start, the page
 * on top a screen further. A finger is followed by the browser itself; the page behind stays back
 * and dims as the stylesheet reads the scroll (`scroll-pages.css`). When the scroll comes to rest
 * on the page behind, the page on top is left (`leave`), as Sable's own swipe leaves it. Coming
 * and going without a finger, the scroll goes to its goal at once and the pages are drawn sliding
 * there by the compositor, on Zobel's spring.
 */

export interface ScrollPagesOptions {
  /** The page on top, which comes and goes with the scroll. */
  top: () => HTMLElement | null;
  /** What the page behind is drawn as: what slides back and dims. */
  behind: () => HTMLElement[];
  /** Leaves the page on top, once the scroll rests on the page behind. */
  leave: () => void;
}

const NEAR = 2;
const AFTER_RESIZE_MS = 500;
const REST_MS = 160;

class ScrollPages {
  readonly #viewport: HTMLElement;
  readonly #options: ScrollPagesOptions;
  #touching = false;
  #following = false;
  #left = false;
  #arrive: (() => void) | null = null;
  #glide: Animation[] | undefined;
  #resizedAt = -Infinity;
  #restTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #stop: (() => void)[] = [];

  constructor(viewport: HTMLElement, options: ScrollPagesOptions) {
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
      if (this.#arrive) return;
      this.#touching = true;
      this.#finishGlide();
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
    const resized = (): void => {
      this.#resizedAt = performance.now();
      if (this.#touching || this.#following || this.#left || this.#arrive) return;
      this.#finishGlide();
      viewport.scrollTo({ left: this.#topLeft, behavior: 'instant' });
    };
    // A ResizeObserver reports once as it starts, for a size that did not change.
    let measured = false;
    const watch = new ResizeObserver(() => {
      if (measured) resized();
      measured = true;
    });
    watch.observe(viewport);
    const turned = (): void => {
      this.#resizedAt = performance.now();
    };
    window.addEventListener('resize', turned);
    this.#stop.push(() => {
      watch.disconnect();
      window.removeEventListener('resize', turned);
    });
  }

  stop(): void {
    this.#finishGlide();
    clearTimeout(this.#restTimer);
    for (const off of this.#stop) off();
    this.#viewport.style.removeProperty('scroll-snap-type');
  }

  /** Where the scroll shows the page on top: a page's width toward the inline end. */
  get #topLeft(): number {
    return inlineSign() * this.#viewport.clientWidth;
  }

  get #showsBehind(): boolean {
    return Math.abs(this.#viewport.scrollLeft) < NEAR;
  }

  /** The page on top has just come: it glides in over the page behind. */
  enter(): void {
    this.#viewport.scrollLeft = 0;
    this.#glideTo(this.#topLeft);
  }

  /** Glides back to the page behind, and `then` leaves the page on top once it is there. */
  back(then: () => void, velocity = 0, pace = 1): void {
    if (this.#left) {
      then();
      return;
    }
    this.#arrive = then;
    this.#following = false;
    this.#glideTo(0, velocity, pace);
  }

  /** Whether the page on top is up, so that going back glides. */
  get covers(): boolean {
    return !this.#left && !this.#showsBehind;
  }

  beginFollow(): void {
    this.#touching = false;
    this.#following = true;
    this.#finishGlide();
    this.#viewport.style.scrollSnapType = 'none';
  }

  /** Where the system's back gesture is: this far from the page on top, in pixels. */
  follow(distance: number): void {
    const width = this.#viewport.clientWidth;
    const moved = Math.min(Math.max(distance, 0), width);
    this.#viewport.scrollLeft = inlineSign() * (width - moved);
  }

  cancelFollow(): void {
    this.#following = false;
    this.#glideTo(this.#topLeft);
  }

  #atRest(): void {
    if (this.#touching || this.#following || this.#glide !== undefined || this.#left) return;
    this.#viewport.style.removeProperty('scroll-snap-type');
    if (!this.#arrive && performance.now() - this.#resizedAt < AFTER_RESIZE_MS) {
      this.#viewport.scrollTo({ left: this.#topLeft, behavior: 'instant' });
      return;
    }
    if (!this.#showsBehind) return;
    this.#left = true;
    const arrive = this.#arrive;
    this.#arrive = null;
    (arrive ?? this.#options.leave)();
  }

  /**
   * Glides to `left` in the compositor: the scroll is there at once, and the page on top, the
   * page behind and its shade are drawn sliding there on Zobel's spring. Snapping waits for the
   * end, since Chrome snaps to where an element is drawn.
   */
  #glideTo(left: number, velocity = 0, pace = 1): void {
    this.#finishGlide();
    const viewport = this.#viewport;
    const from = viewport.scrollLeft;
    const distance = left - from;
    const top = this.#options.top();
    const behind = this.#options.behind();
    viewport.style.scrollSnapType = 'none';
    viewport.scrollLeft = left;
    const still = document.documentElement.dataset.reducedMotion === 'on';
    if (Math.abs(distance) < NEAR || !top || still) {
      this.#atRest();
      return;
    }
    const plan = springPlan(SPRINGS.surface, Math.abs(distance), velocity);
    const timing: KeyframeAnimationOptions = {
      duration: Math.max(plan.durationMs / pace, 1),
      easing: plan.easing,
    };
    const width = Math.max(viewport.clientWidth, 1);
    const root = getComputedStyle(document.documentElement);
    const shift = Number.parseFloat(root.getPropertyValue('--zobel-behind-shift')) / 100 || 0.3;
    const dim = Number.parseFloat(root.getPropertyValue('--zobel-behind-dim')) || 0.2;
    // Where the page behind is drawn at a place of the scroll: it moves with the scroll, less
    // the part it stays back by, which the stylesheet adds as the scroll goes (`stays`). Here the
    // scroll is at `left` already, so the drawing makes up for the rest.
    const stays = (place: number): number => Math.abs(place) * (1 - shift) * inlineSign();
    const shade = (place: number): number => (Math.abs(place) / width) * dim;
    const animations = [
      top.animate([{ translate: `${String(distance)}px 0px` }, { translate: '0px 0px' }], timing),
      ...behind.map((element) =>
        element.animate(
          [
            { translate: `${String(distance + stays(from))}px 0px` },
            { translate: `${String(stays(left))}px 0px` },
          ],
          timing
        )
      ),
      ...behind.slice(0, 1).map((element) =>
        element.parentElement
          ? element.parentElement.animate([{ opacity: shade(from) }, { opacity: shade(left) }], {
              ...timing,
              pseudoElement: '::after',
            })
          : undefined
      ),
    ].filter((animation): animation is Animation => animation !== undefined);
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
    if (!this.#following) this.#viewport.style.removeProperty('scroll-snap-type');
  }
}

/** The pages over others under way as scrolls, the topmost last: a settings page over a thread. */
const open: ScrollPages[] = [];

/** The topmost page over another as a scroll, for the back gesture and the back arrow. */
export function scrollPages(): ScrollPages | null {
  return open.at(-1) ?? null;
}

/** Makes `viewport`, which holds a page behind and a page on top, a scroll that snaps. */
export function scrollPagesOver(options: ScrollPagesOptions): Attachment<HTMLElement> {
  return (viewport) => {
    viewport.dataset.zobelPages = '';
    const pages = new ScrollPages(viewport, options);
    open.push(pages);
    pages.enter();
    return () => {
      pages.stop();
      const index = open.indexOf(pages);
      if (index >= 0) open.splice(index, 1);
      delete viewport.dataset.zobelPages;
    };
  };
}
