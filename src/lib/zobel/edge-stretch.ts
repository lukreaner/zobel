import type { Attachment } from 'svelte/attachments';

import { clamp } from '#lib/clamp.js';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { shouldReduceMotion } from '#lib/ui/motion.js';

import { AT_REST, spring, springBack, type Lag } from './message-physics.js';

/*
 * The numbers of Android's own stretch (`EdgeEffect` since Android 12): how much a pull
 * stretches, the spring that lets go of it, and how much of a fling's speed goes into it.
 */
const LINEAR_STRETCH = 0.016;
const EXPONENTIAL_STRETCH = 0.016;
const PULL_THAT_STRETCHES_MOST = 0.33;
const RELEASE_RAD_S = 24.657;
const RELEASE = spring(RELEASE_RAD_S / (2 * Math.PI), 0.98);
const ABSORBED = 13;
/**
 * At most this share of the list's height is pulled by a glide. A spring this close to critical
 * damping, set off at a speed from rest, goes out to about that speed over its frequency times e,
 * a twenty-fifth of a second later. A faster glide would reach the end of the stretch within one
 * frame, a jolt; held below it, the stretch opens over a few frames even after the fastest flick.
 */
const MOST_ABSORBED_PULL = 0.6;
/** The longest time one frame moves the spring by, so that a late frame slows it instead of jumping. */
const LONGEST_FRAME_S = 0.02;

const SLOWEST_PX_S = 250;
/** Scroll events further apart than this are not one movement. */
const ONE_MOVEMENT_MS = 100;
/** A finger has to move this far before it is clear whether it moves up and down or sideways. */
const DECIDED_PX = 8;
/** A list this close to an end is at it: where it scrolls to is not always a whole pixel. */
const AT_END_PX = 1;
/** A glide goes on for as long as the list scrolls on without a pause longer than this. */
const STILL_GLIDING_MS = 160;

/**
 * Whether the browser stretches or bounces a list at its ends by itself, so that nothing here has
 * to stand in for it. Apple's browsers always have. Android's WebView was announced to do so for
 * a list inside a page from version 144 on, and Zobel relied on that at first; on the phone it
 * was tried on, the list stopped dead all the same. So on Android the stretch is always Zobel's.
 */
export function browserStretches(userAgent: string): boolean {
  return /\b(iPhone|iPad|iPod|Macintosh)\b/.test(userAgent) && !/\bChrom(e|ium)\//.test(userAgent);
}

/**
 * By how much of its height a list is stretched when it is pulled `pulled` of its height past
 * its end: Android's curve, which rises fast at first and comes to about three percent.
 */
export function stretchOf(pulled: number): number {
  const pull = clamp(pulled, 0, 1);
  return (
    LINEAR_STRETCH * pull +
    EXPONENTIAL_STRETCH * (1 - Math.exp((-pull * Math.E) / PULL_THAT_STRETCHES_MOST))
  );
}

/**
 * The speed a list `heightPx` high arriving at its end at `scrollPxPerS` (positive toward the end
 * of the list) goes on pulling at that end with, in pixels a second down the screen.
 */
export function absorbed(scrollPxPerS: number, heightPx: number): number {
  if (Math.abs(scrollPxPerS) < SLOWEST_PX_S) return 0;
  const most = MOST_ABSORBED_PULL * heightPx * RELEASE_RAD_S * Math.E;
  return clamp(-scrollPxPerS * ABSORBED, -most, most);
}

function atRest(lag: Lag): boolean {
  return Math.abs(lag.offset) < 0.5 && Math.abs(lag.speed) < 20;
}

/**
 * Stretches a list at its ends the way Android does, where the browser stops it dead and has no
 * such effect of its own (see `browserStretches`): pulled past an end the list is stretched from
 * that end, one that glides into an end takes the speed up as a stretch, and a spring lets go.
 * For an element that scrolls up and down: the list of chats, and a chat itself.
 *
 * Only a glide that a finger or a wheel set off is taken up. A chat is also scrolled by the app,
 * step after step while pictures arrive below, and that must not make it wobble.
 *
 * The element is scaled as a whole and cut off where it would grow out of its place, so whatever
 * measures inside it, as Sable's list of chats does for the rows it draws, sees nothing of it.
 * Behind "Motion and touch feedback like an app".
 */
export const edgeStretch: Attachment<HTMLElement> = (scroller) => {
  if (!preferences.zobelMotion || browserStretches(navigator.userAgent)) return;

  /** How far the list is pulled past an end, in pixels: past its start is positive. */
  let lag: Lag = AT_REST;
  let frame = 0;
  let lastTime = 0;
  let touching = false;
  let height = scroller.clientHeight;
  /** Where the finger was when the list reached its start or its end under it. */
  let startY: number | null = null;
  let endY: number | null = null;
  let downAt: { x: number; y: number } | null = null;
  let sideways: boolean | null = null;
  let lastTop = scroller.scrollTop;
  let lastAt = 0;
  let speed = 0;
  /** When the list last moved because of a finger or a wheel, a glide after them included. */
  let drivenAt = -Infinity;

  const show = (pulledPx: number): void => {
    const scale = 1 + stretchOf(Math.abs(pulledPx) / Math.max(height, 1));
    if (scale < 1.0002) {
      scroller.style.scale = '';
      scroller.style.transformOrigin = '';
      scroller.style.clipPath = '';
      return;
    }
    const fromStart = pulledPx > 0;
    scroller.style.transformOrigin = fromStart ? 'center top' : 'center bottom';
    scroller.style.scale = `1 ${scale.toFixed(4)}`;
    // Cut off what the stretch pushes out of the element's place, over its neighbours.
    const cut = (height * (1 - 1 / scale)).toFixed(1);
    scroller.style.clipPath = fromStart ? `inset(0 0 ${cut}px 0)` : `inset(${cut}px 0 0 0)`;
  };

  const step = (now: number): void => {
    frame = 0;
    const side = Math.sign(lag.offset) || Math.sign(lag.speed);
    const next = springBack(lag, Math.min((now - lastTime) / 1000, LONGEST_FRAME_S), RELEASE);
    lag = { offset: clamp(next.offset, -height, height), speed: next.speed };
    lastTime = now;
    // An end only stretches outward: back in its shape the list stays there.
    if (atRest(lag) || Math.sign(lag.offset) === -side) {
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

  const hold = (pulledPx: number): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    lag = { offset: pulledPx, speed: 0 };
    show(pulledPx);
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
    const driven = touching || now - drivenAt < STILL_GLIDING_MS;
    if (driven) drivenAt = now;
    if (touching || !driven || frame !== 0 || shouldReduceMotion()) return;
    height = scroller.clientHeight;
    // A jump, as to the start of the list at the press of a key, is no glide.
    if (Math.abs(top - before) > height) return;
    const end = scroller.scrollHeight - height;
    const arrived =
      (top <= 0 && before > 0) || (top >= end - AT_END_PX && before < end - AT_END_PX);
    // A chat already landing on its message springs needs no second bounce. Scaling
    // the whole viewport here would also distort the row heights the timeline measures.
    if (!arrived || 'zobelSwinging' in scroller.dataset) return;
    // The last step is cut short by the end itself, so the one before it tells the speed better.
    const arriving = Math.abs(earlier) > Math.abs(speed) && earlier * speed > 0 ? earlier : speed;
    const pull = absorbed(arriving, height);
    if (pull === 0) return;
    lag = { offset: 0, speed: pull };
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
    const end = scroller.scrollHeight - height;
    startY = top <= 0 ? (startY ?? y) : null;
    endY = top >= end - AT_END_PX ? (endY ?? y) : null;
    if (startY !== null && y > startY) hold(Math.min(y - startY, height));
    else if (endY !== null && y < endY) hold(-Math.min(endY - y, height));
    else if (lag.offset !== 0) letGo();
  };

  /** What the finger went down on. Its later moves are told to that element only. */
  let touched: EventTarget | null = null;

  const unhand = (): void => {
    touched?.removeEventListener('touchmove', moved as EventListener);
    touched?.removeEventListener('touchend', up as EventListener);
    touched?.removeEventListener('touchcancel', up as EventListener);
    touched = null;
  };

  function up(event: TouchEvent): void {
    if (event.touches.length > 0) return;
    unhand();
    touching = false;
    downAt = null;
    // Only a finger that moved the list up or down sets off a glide. After a tap, as on the
    // button down to the newest message, the list is moved by the app.
    if (sideways === false) drivenAt = performance.now();
    letGo();
  }

  const wheeled = (): void => {
    drivenAt = performance.now();
  };

  const down = (event: TouchEvent): void => {
    touching = true;
    startY = null;
    endY = null;
    sideways = null;
    height = scroller.clientHeight;
    const touch = event.touches.item(0);
    downAt = touch ? { x: touch.clientX, y: touch.clientY } : null;
    // Caught while the spring lets go, it waits as it is for what the finger does.
    if (frame !== 0) hold(lag.offset);
    // A list that only draws the rows in view takes the row under the finger out while it
    // scrolls. The finger's moves and its lifting are then told to that row alone and never
    // reach the list, so they are listened for on the row itself.
    unhand();
    touched = event.target;
    touched?.addEventListener('touchmove', moved as EventListener, { passive: true });
    touched?.addEventListener('touchend', up as EventListener, { passive: true });
    touched?.addEventListener('touchcancel', up as EventListener, { passive: true });
  };

  // Should a browser have an effect of its own at the ends after all, it stays out of this one.
  scroller.style.overscrollBehaviorY = 'none';
  scroller.addEventListener('scroll', scrolled, { passive: true });
  scroller.addEventListener('touchstart', down, { passive: true });
  scroller.addEventListener('wheel', wheeled, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    unhand();
    scroller.removeEventListener('scroll', scrolled);
    scroller.removeEventListener('touchstart', down);
    scroller.removeEventListener('wheel', wheeled);
    scroller.style.overscrollBehaviorY = '';
    show(0);
  };
};
