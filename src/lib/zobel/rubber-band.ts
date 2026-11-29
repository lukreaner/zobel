import type { Attachment } from 'svelte/attachments';

import { clamp } from '#lib/clamp.js';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { shouldReduceMotion } from '#lib/ui/motion.js';

import { AT_REST, resting, spring, springBack, type Lag } from './message-physics.js';

/** Back in place within a third of a second, without swinging past it. */
const BAND = spring(3, 1);
/** How much of the speed a list arrives with at its end carries it past that end. */
const CARRIED = 0.5;
const FASTEST_PX_S = 2600;
const SLOWEST_PX_S = 250;
/** Scroll events further apart than this are not one movement. */
const ONE_MOVEMENT_MS = 100;
/** A finger has to move this far before it is clear whether it moves up and down or sideways. */
const DECIDED_PX = 8;

/**
 * How far a list gives way when it is pulled `pulledPx` past its end: less and less the further
 * it is pulled, and never further than about half its height. The curve is the one iOS uses.
 */
export function giveWay(pulledPx: number, heightPx: number): number {
  if (pulledPx <= 0 || heightPx <= 0) return 0;
  return (1 - 1 / ((pulledPx * 0.55) / heightPx + 1)) * heightPx;
}

/**
 * The speed a list is carried past its end with, in pixels a second down the screen, when it
 * arrives there scrolling at `scrollPxPerS` (positive toward the end of the list).
 */
export function carriedPast(scrollPxPerS: number): number {
  if (Math.abs(scrollPxPerS) < SLOWEST_PX_S) return 0;
  return clamp(-scrollPxPerS * CARRIED, -FASTEST_PX_S, FASTEST_PX_S);
}

/**
 * A list that gives way at its ends like a rubber band and springs back, where the browser stops
 * it dead: pulled further at an end it follows the finger ever more reluctantly, and one that
 * glides into an end runs a little past it. For an element that scrolls up and down.
 *
 * The element is moved as a whole and cut off where it would leave its place, so whatever
 * measures inside it, as Sable's list of chats does for the rows it draws, sees nothing of it.
 * Behind "Motion and touch feedback like an app".
 */
export const rubberBand: Attachment<HTMLElement> = (scroller) => {
  if (!preferences.zobelMotion) return;

  let lag: Lag = AT_REST;
  let frame = 0;
  let lastTime = 0;
  let touching = false;
  /** Where the finger was when the list reached its start or its end under it. */
  let startY: number | null = null;
  let endY: number | null = null;
  let downAt: { x: number; y: number } | null = null;
  let sideways: boolean | null = null;
  let lastTop = scroller.scrollTop;
  let lastAt = 0;
  let speed = 0;

  const show = (offset: number): void => {
    const shown = Math.round(offset * 10) / 10;
    if (shown === 0) {
      scroller.style.translate = '';
      scroller.style.clipPath = '';
      return;
    }
    scroller.style.translate = `0 ${String(shown)}px`;
    // Cut off what the move pushes out of the element's place, over its neighbours.
    scroller.style.clipPath =
      shown > 0 ? `inset(0 0 ${String(shown)}px 0)` : `inset(${String(-shown)}px 0 0 0)`;
  };

  const step = (now: number): void => {
    frame = 0;
    const side = Math.sign(lag.offset) || Math.sign(lag.speed);
    lag = springBack(lag, Math.min((now - lastTime) / 1000, 0.05), BAND);
    lastTime = now;
    // An end only gives way outward: back in its place the list stays there.
    if (resting(lag) || Math.sign(lag.offset) === -side) {
      lag = AT_REST;
      show(0);
      return;
    }
    show(lag.offset);
    frame = requestAnimationFrame(step);
  };

  const letGo = (): void => {
    if (frame !== 0 || (lag.offset === 0 && lag.speed === 0)) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(step);
  };

  const hold = (offset: number): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    lag = { offset, speed: 0 };
    show(offset);
  };

  const scrolled = (): void => {
    const now = performance.now();
    const top = scroller.scrollTop;
    const before = lastTop;
    const earlier = speed;
    const passed = now - lastAt;
    speed = passed > 0 && passed < ONE_MOVEMENT_MS ? ((top - before) / passed) * 1000 : 0;
    lastTop = top;
    lastAt = now;
    if (touching || frame !== 0 || shouldReduceMotion()) return;
    // A jump, as to the start of the list at the press of a key, is no glide.
    if (Math.abs(top - before) > scroller.clientHeight) return;
    const end = scroller.scrollHeight - scroller.clientHeight;
    const arrived = (top <= 0 && before > 0) || (top >= end - 0.5 && before < end - 0.5);
    if (!arrived) return;
    // The last step is cut short by the end itself, so the one before it tells the speed better.
    const arriving = Math.abs(earlier) > Math.abs(speed) && earlier * speed > 0 ? earlier : speed;
    const carried = carriedPast(arriving);
    if (carried === 0) return;
    lag = { offset: 0, speed: carried };
    letGo();
  };

  const moved = (event: TouchEvent): void => {
    const touch = event.touches.item(0);
    if (!touch || event.touches.length > 1 || shouldReduceMotion()) return;
    downAt ??= { x: touch.clientX, y: touch.clientY };
    if (sideways === null) {
      const across = Math.abs(touch.clientX - downAt.x);
      const along = Math.abs(touch.clientY - downAt.y);
      if (Math.max(across, along) >= DECIDED_PX) sideways = across > along;
    }
    if (sideways !== false) return;
    const y = touch.clientY;
    const top = scroller.scrollTop;
    const end = scroller.scrollHeight - scroller.clientHeight;
    startY = top <= 0 ? (startY ?? y) : null;
    endY = top >= end - 0.5 ? (endY ?? y) : null;
    const height = scroller.clientHeight;
    if (startY !== null && y > startY) hold(giveWay(y - startY, height));
    else if (endY !== null && y < endY) hold(-giveWay(endY - y, height));
    else if (lag.offset !== 0) letGo();
  };

  const down = (event: TouchEvent): void => {
    touching = true;
    startY = null;
    endY = null;
    sideways = null;
    const touch = event.touches.item(0);
    downAt = touch ? { x: touch.clientX, y: touch.clientY } : null;
    // Caught while it springs back, it waits where it is for what the finger does.
    if (frame !== 0) hold(lag.offset);
  };

  const up = (event: TouchEvent): void => {
    if (event.touches.length > 0) return;
    touching = false;
    downAt = null;
    letGo();
  };

  scroller.addEventListener('scroll', scrolled, { passive: true });
  scroller.addEventListener('touchstart', down, { passive: true });
  scroller.addEventListener('touchmove', moved, { passive: true });
  scroller.addEventListener('touchend', up, { passive: true });
  scroller.addEventListener('touchcancel', up, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    scroller.removeEventListener('scroll', scrolled);
    scroller.removeEventListener('touchstart', down);
    scroller.removeEventListener('touchmove', moved);
    scroller.removeEventListener('touchend', up);
    scroller.removeEventListener('touchcancel', up);
    show(0);
  };
};
