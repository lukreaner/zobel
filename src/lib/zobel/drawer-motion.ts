import { on } from 'svelte/events';

import { clamp } from '#lib/clamp.js';
import { VELOCITY_THRESHOLD } from '#lib/ui/swipe-gesture.js';

/** How the strip of list and chat finishes its way once the finger lets go. */
export interface Settle {
  durationMs: number;
  easing: string;
}

const SHORTEST_MS = 180;
const LONGEST_MS = 420;
/** A slide that starts at the finger's speed and brakes evenly takes about this many times as
    long as the finger would have needed for the rest of the way. */
const BRAKING = 2.6;
const EASE_X1 = 0.3;

/**
 * The slide after a drag: `position` is the strip's offset in pixels (0 shows the list,
 * `-width * sign` the chat) and `velocity` the finger's speed in pixels per millisecond, to the
 * right being positive. It ends where Sable's own rule in `MobileNavDrawer.svelte` sends it, but
 * carries on at the finger's speed instead of starting over with a fixed curve.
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
  const speed = Math.max(0, showsList ? towardList : -towardList);
  const durationMs = Math.round(
    clamp((BRAKING * remaining) / Math.max(speed, 0.05), SHORTEST_MS, LONGEST_MS)
  );
  // The curve's first slope is y1 / x1, in units of the whole way per whole duration.
  const y1 = clamp((speed * durationMs * EASE_X1) / Math.max(remaining, 1), 0, 1);
  return { durationMs, easing: `cubic-bezier(${String(EASE_X1)}, ${y1.toFixed(3)}, 0.2, 1)` };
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

/**
 * Listens beside Sable's own handlers on the strip of list and chat (`MobileNavDrawer.svelte`):
 * tells the stylesheet how far a finger has dragged it, and how the slide after the finger lets
 * go should run. Changes nothing about where the strip ends up.
 */
export function watchDrawer(): () => void {
  let samples: Sample[] = [];
  let forget: ReturnType<typeof setTimeout> | undefined;
  const watched = new WeakSet<HTMLElement>();

  const follow = (track: HTMLElement): void => {
    if (watched.has(track)) return;
    watched.add(track);
    const write = (): void => {
      const offset = draggedOffset(track.style.transform);
      if (offset === null) return;
      const sign = Number(getComputedStyle(track).getPropertyValue('--inline-sign')) < 0 ? -1 : 1;
      const progress = clamp((-offset * sign) / Math.max(track.clientWidth / 2, 1), 0, 1);
      const value = progress.toFixed(4);
      if (track.style.getPropertyValue('--zobel-drawer-progress') !== value)
        track.style.setProperty('--zobel-drawer-progress', value);
    };
    new MutationObserver(write).observe(track, { attributes: true, attributeFilter: ['style'] });
  };

  const start = (event: TouchEvent): void => {
    samples = [];
    const track = trackOf(event.target);
    if (!track) return;
    follow(track);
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
    const offset = draggedOffset(track.style.transform);
    if (offset === null) return;
    const sign = Number(getComputedStyle(track).getPropertyValue('--inline-sign')) < 0 ? -1 : 1;
    const velocity = event.type === 'touchcancel' ? 0 : speedOf(samples);
    const settle = settleAfterRelease(offset, track.clientWidth / 2, velocity, sign);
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
