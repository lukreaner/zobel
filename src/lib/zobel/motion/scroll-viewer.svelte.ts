import { tick } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

import './scroll-viewer.css';

/**
 * The picture viewer's swipes carried by the browser as scrolls that snap (Appearance → "Native
 * animations"), as the chat over the list is (`scroll-drawer.svelte.ts`).
 *
 * Two scrolls, one in the other: across, the picture before, this one and the one after; down,
 * an empty page above and below them. A finger is followed by the browser itself, off the page's
 * script, and Chrome keeps a swipe to the scroll it started in. Once a scroll comes to rest on the
 * picture before or after, the viewer goes there and the scroll is set back to the middle at
 * once, where that picture now is; at rest on an empty page, the viewer closes. The viewer fades
 * with the scroll down through a scroll timeline (`scroll-viewer.css`).
 *
 * Pinching stays the viewer's own: a second finger keeps the browser from scrolling at all, and
 * a picture zoomed in is moved by the viewer, while the scrolls hold still.
 */

export interface ScrollViewerOptions {
  previous: () => void;
  next: () => void;
  close: () => void;
}

const AFTER_RESIZE_MS = 500;
const LEAVE_MS = 220;
const NEAR = 2;
const REST_MS = 160;

class ScrollViewer {
  readonly #down: HTMLElement;
  readonly #options: ScrollViewerOptions;
  #touching = false;
  #resizedAt = -Infinity;
  #closed = false;
  readonly #stop: (() => void)[] = [];

  constructor(down: HTMLElement, options: ScrollViewerOptions) {
    this.#down = down;
    this.#options = options;
    const across = this.#across;
    for (const scroller of [down, across]) {
      if (!scroller) continue;
      this.#stop.push(
        on(
          scroller,
          'touchstart',
          () => {
            this.#touching = true;
          },
          { passive: true }
        ),
        on(
          scroller,
          'touchend',
          (event) => {
            if (event.touches.length === 0) this.#touching = false;
          },
          { passive: true }
        ),
        on(
          scroller,
          'touchcancel',
          (event) => {
            if (event.touches.length === 0) this.#touching = false;
          },
          { passive: true }
        )
      );
      if ('onscrollend' in window) {
        this.#stop.push(
          on(scroller, 'scrollend', () => {
            void this.#atRest(scroller);
          })
        );
      } else {
        let timer: ReturnType<typeof setTimeout> | undefined;
        this.#stop.push(
          on(scroller, 'scroll', () => {
            clearTimeout(timer);
            timer = setTimeout(() => void this.#atRest(scroller), REST_MS);
          }),
          () => {
            clearTimeout(timer);
          }
        );
      }
    }
    // A ResizeObserver reports once as it starts, for a size that did not change.
    let measured = false;
    const watch = new ResizeObserver(() => {
      if (measured) {
        this.#resizedAt = performance.now();
        this.align();
      }
      measured = true;
    });
    watch.observe(down);
    const turned = (): void => {
      this.#resizedAt = performance.now();
    };
    window.addEventListener('resize', turned);
    this.#stop.push(() => {
      watch.disconnect();
      window.removeEventListener('resize', turned);
    });
    // A second finger is a pinch, which the viewer follows itself: the browser does not scroll.
    const stage = down.parentElement;
    if (stage) {
      this.#stop.push(
        on(
          stage,
          'touchstart',
          (event) => {
            if (event.touches.length > 1 && event.cancelable) event.preventDefault();
          },
          { passive: false }
        )
      );
    }
    this.align();
  }

  stop(): void {
    for (const off of this.#stop) off();
  }

  get #across(): HTMLElement | null {
    return this.#down.querySelector<HTMLElement>(':scope > .zobel-viewer-across');
  }

  get #current(): HTMLElement | null {
    return this.#across?.querySelector<HTMLElement>(':scope > .zobel-viewer-page.current') ?? null;
  }

  /** Puts the picture shown in the middle of both scrolls, at once. */
  align(): void {
    const across = this.#across;
    const current = this.#current;
    // Both scrolls are positioned, so their pages' offsets are places in them.
    this.#down.scrollTop = across ? across.offsetTop : 0;
    if (across && current) across.scrollLeft = current.offsetLeft;
  }

  /**
   * The picture was let go of up or down, `away` pixels from its place: it goes on off the screen
   * as the viewer fades, in the compositor, and then the viewer closes.
   */
  #leave(across: HTMLElement, away: number): void {
    const viewer = this.#down.closest<HTMLElement>('.viewer');
    const still = document.documentElement.dataset.reducedMotion === 'on';
    if (!viewer || still) {
      this.#options.close();
      return;
    }
    const height = this.#down.clientHeight;
    const timing: KeyframeAnimationOptions = {
      duration: LEAVE_MS,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      fill: 'forwards',
    };
    const out = across.animate(
      [{ translate: '0 0' }, { translate: `0 ${String(away > 0 ? -height : height)}px` }],
      timing
    );
    viewer.animate([{ opacity: getComputedStyle(viewer).opacity }, { opacity: 0 }], timing);
    void out.finished.then(
      () => {
        this.#options.close();
      },
      () => {
        this.#options.close();
      }
    );
  }

  async #atRest(scroller: HTMLElement): Promise<void> {
    if (this.#touching || this.#closed) return;
    if (performance.now() - this.#resizedAt < AFTER_RESIZE_MS) {
      this.align();
      return;
    }
    const across = this.#across;
    if (scroller === this.#down) {
      if (!across) return;
      const away = this.#down.scrollTop - across.offsetTop;
      if (Math.abs(away) < NEAR) return;
      this.#closed = true;
      this.#leave(across, away);
      return;
    }
    const current = this.#current;
    if (!across || !current) return;
    const left = across.scrollLeft;
    const middle = current.offsetLeft;
    if (Math.abs(left - middle) < across.clientWidth / 2) return;
    if (left < middle) this.#options.previous();
    else this.#options.next();
    // The picture gone to is now in the middle page.
    await tick();
    this.align();
  }
}

/** Makes the viewer's two scrolls carry its swipes (`MediaViewer.svelte`). */
export function scrollViewer(
  options: ScrollViewerOptions,
  ready: (viewer: ScrollViewer | null) => void
): Attachment<HTMLElement> {
  return (down) => {
    const viewer = new ScrollViewer(down, options);
    ready(viewer);
    return () => {
      viewer.stop();
      ready(null);
    };
  };
}

export type { ScrollViewer };
