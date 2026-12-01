import { on } from 'svelte/events';

import { clamp } from '#lib/clamp.js';
import { VELOCITY_THRESHOLD } from '#lib/ui/swipe-gesture.js';

import { springPlan, SPRINGS } from './motion/spring.js';

/** How the strip of list and chat finishes its way once the finger lets go. */
export interface Settle {
  durationMs: number;
  easing: string;
}

/**
 * The slide after a drag: `position` is the strip's offset in pixels (0 shows the list,
 * `-width * sign` the chat) and `velocity` the finger's speed in pixels per millisecond, to the
 * right being positive. It ends where Sable's own rule in `MobileNavDrawer.svelte` sends it, but
 * carries on at the finger's speed as a spring would, instead of starting over with a fixed
 * curve.
 */
export function settleAfterRelease(
  position: number,
  width: number,
  velocity: number,
  sign: 1 | -1
): Settle {
  const progress = clamp((-position * sign) / Math.max(width, 1), 0, 1);
  const towardList = velocity * sign;
  const showsList = Math.abs(velocity) > VELOCITY_THRESHOLD ? towardList > 0 : progress < 0.5;
  const remaining = (showsList ? progress : 1 - progress) * width;
  const plan = springPlan(SPRINGS.surface, remaining, showsList ? towardList : -towardList);
  return { durationMs: plan.durationMs, easing: plan.easing };
}

/** The strip's offset in pixels while a finger holds it, which Sable writes as `translate3d`. */
export function draggedOffset(transform: string): number | null {
  const match = /translate3d\(\s*(-?[\d.]+)px/.exec(transform);
  return match ? Number(match[1]) : null;
}

interface Sample {
  x: number;
  at: number;
}

const SPEED_WINDOW_MS = 100;
const SETTLE_MEMORY_MS = 700;

function speedOf(samples: readonly Sample[]): number {
  const last = samples.at(-1);
  const first = samples.find((sample) => last && last.at - sample.at <= SPEED_WINDOW_MS);
  if (!first || !last || last.at === first.at) return 0;
  return (last.x - first.x) / (last.at - first.at);
}

function trackOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return (
    target.closest('.drawer-viewport')?.querySelector<HTMLElement>(':scope > .drawer-track') ?? null
  );
}

/** What a drag of the strip needs to know, read once when the finger goes down. */
interface Drag {
  panel: HTMLElement | null;
  sign: 1 | -1;
  /** The width of one page of the strip: the list's, and the chat's. */
  width: number;
}

const drags = new WeakMap<HTMLElement, Drag>();

function measureDrag(track: HTMLElement): Drag {
  const drag: Drag = {
    panel: track.querySelector<HTMLElement>(':scope > .navigation-panel'),
    sign: Number(getComputedStyle(track).getPropertyValue('--inline-sign')) < 0 ? -1 : 1,
    width: Math.max(track.clientWidth / 2, 1),
  };
  drags.set(track, drag);
  return drag;
}

/** Strips whose slide to the list `slideToList` has taken over. */
const handedOver = new WeakSet<HTMLElement>();

/**
 * Listens beside Sable's own handlers on the strip of list and chat (`MobileNavDrawer.svelte`):
 * tells the stylesheet how far a finger has dragged it, and how the slide after the finger lets
 * go should run. Changes nothing about where the strip ends up.
 *
 * It runs for every move of the finger, so it reads nothing from the page then: what it needs is
 * measured when the finger goes down. And it writes how far the strip is dragged on the list
 * alone, in a property that the list's children do not inherit (`motion.css`). Written on the
 * strip, as it was, every move made the browser work out the styles of both pages anew, which on
 * a phone took longer than a frame.
 */
export function watchDrawer(): () => void {
  let samples: Sample[] = [];
  let forget: ReturnType<typeof setTimeout> | undefined;
  const watched = new WeakSet<HTMLElement>();

  const follow = (track: HTMLElement): void => {
    if (watched.has(track)) return;
    watched.add(track);
    const write = (): void => {
      if (handedOver.has(track)) return;
      const offset = draggedOffset(track.style.transform);
      if (offset === null) return;
      const drag = drags.get(track) ?? measureDrag(track);
      if (!drag.panel?.isConnected) return;
      const progress = clamp((-offset * drag.sign) / drag.width, 0, 1);
      const value = progress.toFixed(4);
      if (drag.panel.style.getPropertyValue('--zobel-drawer-progress') !== value)
        drag.panel.style.setProperty('--zobel-drawer-progress', value);
    };
    new MutationObserver(write).observe(track, { attributes: true, attributeFilter: ['style'] });
  };

  const start = (event: TouchEvent): void => {
    samples = [];
    const track = trackOf(event.target);
    if (!track) return;
    follow(track);
    measureDrag(track);
    clearTimeout(forget);
    track.style.removeProperty('--zobel-slide-ms');
    track.style.removeProperty('--zobel-slide-ease');
  };

  const move = (event: TouchEvent): void => {
    if (event.touches.length !== 1) return;
    samples.push({ x: event.touches[0].clientX, at: event.timeStamp });
    if (samples.length > 12) samples.shift();
  };

  const end = (event: TouchEvent): void => {
    const track = trackOf(event.target);
    // Sable marks the strip while it follows a finger; a plain tap or a scroll leaves it alone.
    if (!track?.classList.contains('dragging')) return;
    if (handedOver.has(track)) return;
    const offset = draggedOffset(track.style.transform);
    if (offset === null) return;
    const { sign, width } = drags.get(track) ?? measureDrag(track);
    const velocity = event.type === 'touchcancel' ? 0 : speedOf(samples);
    const settle = settleAfterRelease(offset, width, velocity, sign);
    track.style.setProperty('--zobel-slide-ms', `${String(settle.durationMs)}ms`);
    track.style.setProperty('--zobel-slide-ease', settle.easing);
    clearTimeout(forget);
    forget = setTimeout(() => {
      track.style.removeProperty('--zobel-slide-ms');
      track.style.removeProperty('--zobel-slide-ease');
    }, SETTLE_MEMORY_MS);
  };

  const stop = [
    on(document, 'touchstart', start, { capture: true, passive: true }),
    on(document, 'touchmove', move, { capture: true, passive: true }),
    on(document, 'touchend', end, { capture: true, passive: true }),
    on(document, 'touchcancel', end, { capture: true, passive: true }),
  ];
  return () => {
    for (const off of stop) off();
    clearTimeout(forget);
  };
}

/** How long a slide `slideToList` started may wait for Sable to let go of the strip. */
const LONGEST_WAIT_MS = 2000;

/**
 * Slides the strip from where the back gesture left it to the list at once, at the gesture's
 * speed, while Sable still holds it there (`back-gesture.ts`).
 *
 * The app has to go back before Sable lets go, or the strip would head back to the chat first.
 * Going back is work for the page, a frame or more on a phone, and the chat stood still all that
 * time. So the slide is started here, in the browser's compositor, where that work cannot hold it
 * up: the strip and the list behind it get a transition to where they end up anyway, and the
 * list's shadow fades. Sable then lets go to the same place, and once both are done the strip is
 * handed back to the stylesheet.
 */
export function slideToList(track: HTMLElement, settle: Settle): void {
  const offset = draggedOffset(track.style.transform);
  const panel = track.querySelector<HTMLElement>(':scope > .navigation-panel');
  if (offset === null || !panel) return;
  handedOver.add(track);
  const timing = `${String(settle.durationMs)}ms ${settle.easing}`;
  const covered = Number(getComputedStyle(panel, '::after').opacity) || 0;

  track.style.transition = `transform ${timing}`;
  // Written as Sable's stylesheet has it for the open list. In another form the browser would
  // take Sable's letting go for a change and start the slide over.
  track.style.transform = 'translateX(0px)';
  panel.style.transition = `transform ${timing}`;
  panel.style.transform = 'none';
  const shade = panel.animate([{ opacity: covered }, { opacity: 0 }], {
    duration: settle.durationMs,
    easing: settle.easing,
    fill: 'forwards',
    pseudoElement: '::after',
  });

  let slid = false;
  const handBack = (): void => {
    watch.disconnect();
    clearTimeout(timer);
    panel.style.setProperty('--zobel-drawer-progress', '0');
    panel.style.removeProperty('transition');
    panel.style.removeProperty('transform');
    track.style.removeProperty('transition');
    shade.cancel();
    handedOver.delete(track);
  };
  // Sable lets go by taking its offset off the strip.
  const letGo = (): boolean => track.style.transform === '';
  const watch = new MutationObserver(() => {
    if (slid && letGo()) handBack();
  });
  watch.observe(track, { attributes: true, attributeFilter: ['style'] });
  const timer = setTimeout(handBack, settle.durationMs + LONGEST_WAIT_MS);
  void shade.finished.then(
    () => {
      slid = true;
      if (letGo()) handBack();
    },
    () => {}
  );
}
