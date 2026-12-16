import type { Attachment } from 'svelte/attachments';

import { liveQuality, type Quality } from './live-chats/quality.svelte.js';
import { clamp } from '#lib/clamp.js';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { shouldReduceMotion } from '#lib/ui/motion.js';

export type PhysicsStrength = 'off' | 'light' | 'medium' | 'strong';

/** How much of what a row would stay behind by it really does, and how far at most, in pixels. */
const STRENGTH: Record<PhysicsStrength, { gain: number; limit: number }> = {
  off: { gain: 0, limit: 0 },
  light: { gain: 0.55, limit: 10 },
  medium: { gain: 1, limit: 18 },
  strong: { gain: 1.7, limit: 30 },
};

/** A row this far from the finger stays behind by the largest share. */
const REACH_PX = 1500;
const LARGEST_SHARE = 0.45;
/** A spring by how hard it pulls and how much it brakes. */
export interface Spring {
  stiffness: number;
  damping: number;
}

/** A spring that swings `swingsPerSecond` times a second; `damping` 1 comes to rest without swinging past. */
export function spring(swingsPerSecond: number, damping: number): Spring {
  const swing = 2 * Math.PI * swingsPerSecond;
  return { stiffness: swing * swing, damping: 2 * damping * swing };
}

/** The spring that pulls a row back: about two and a half swings a second, soon at rest. */
const ROW_SWINGS_PER_SECOND = 2.4;
const ROW_SPRING = spring(ROW_SWINGS_PER_SECOND, 0.72);
// Preserve the original feel in Eco and when elastic bubbles are switched off.
// At higher levels let the rows travel further and cross their resting point twice.
const PROFILES = [
  { pull: ROW_SPRING, reach: 1, travel: 1 },
  { pull: ROW_SPRING, reach: 1, travel: 1 },
  { pull: spring(ROW_SWINGS_PER_SECOND, 0.62), reach: 1.25, travel: 1.08 },
  { pull: spring(ROW_SWINGS_PER_SECOND, 0.39), reach: 2.45, travel: 1.65 },
] as const;
/**
 * How fast a message goes on toward its place when the chat stops at its end, as a multiple of
 * its spring's frequency times how far it lags. Left at rest there, the messages stood still for
 * a moment after the list did and then crept back, which felt dead. With this they carry on at
 * once and go past their places by some pixels: a couple when light, about ten at the medium
 * strength, as Zobel 0.15.0 had it, more when strong.
 */
const LANDING: Record<PhysicsStrength, number> = { off: 0, light: 1.5, medium: 3, strong: 4 };
/** A scroll this soon after one that a finger or a wheel made is still that glide. */
const STILL_GLIDING_MS = 160;
// The last sample is often clipped by an edge. Ignore speed from an earlier gesture.
const SPEED_WINDOW_MS = 90;
const LONGEST_STEP_S = 0.008;
/** A scroll counts as going on for this long after the browser last reported one. */
const STILL_SCROLLING_MS = 150;
/**
 * The longest time one frame moves the springs by. A frame that comes late, as when the page is
 * busy the moment the chat arrives at its end, would otherwise move every message by all that
 * time at once: a jump. Held to about a frame and a half, the messages are slowed down instead.
 */
const LONGEST_FRAME_S = 0.02;
/** How far beyond the screen, as a share of its height, messages still swing. */
const SWING_MARGIN = 0.2;
/** How long a changed list waits for the resize observer to measure it. */
const STALE_WAIT_MS = 40;

/** How far a row is from its place, in pixels down the screen, and how fast that changes. */
export interface Lag {
  offset: number;
  speed: number;
}

export const AT_REST: Lag = { offset: 0, speed: 0 };

/**
 * The share of a scroll that a row stays behind by: none under the finger, more the further away
 * it is, as in the message lists of iOS, where the bubbles seem to hang on springs.
 */
export function shareBehind(distancePx: number): number {
  return Math.min(Math.abs(distancePx) / REACH_PX, LARGEST_SHARE);
}

/** The lag after the list has scrolled by `scrolledPx` (down the list is positive). */
export function scrollLag(
  lag: Lag,
  scrolledPx: number,
  distancePx: number,
  strength: PhysicsStrength,
  quality: Quality = 0
): Lag {
  const { reach, travel } = PROFILES[quality];
  const { gain, limit } = STRENGTH[strength];
  const offset = clamp(
    lag.offset + scrolledPx * shareBehind(distancePx * reach) * gain,
    -limit * travel,
    limit * travel
  );
  return { offset, speed: lag.speed };
}

/**
 * The speed a message that lags `offset` pixels behind goes on with toward its place when the
 * chat stops at its start or end.
 */
export function landing(offset: number, strength: PhysicsStrength): number {
  return -LANDING[strength] * 2 * Math.PI * ROW_SWINGS_PER_SECOND * offset;
}

/** At an edge, the last few pixels may say little about the speed of a fling.
 * Let the approach carry even newly mounted rows through their resting point.
 * Cap the launch speed independently of the spring's lower damping. */
function impactSpeed(
  offset: number,
  approach: number,
  strength: PhysicsStrength,
  quality: Quality
): number {
  if (quality < 2) return landing(offset, strength);
  const limit = STRENGTH[strength].limit;
  const direction = Math.sign(approach);
  const carry = clamp((Math.abs(approach) - 200) / 2200, 0, 1);
  const intense = quality === 3;
  const distance = Math.max(0, direction * offset, carry * limit * (intense ? 0.9 : 0.5));
  const launch = intense ? 2.6 : 2.85;
  const cap = limit * (intense ? 1.27 : 1.12);
  return -direction * 2 * Math.PI * ROW_SWINGS_PER_SECOND * launch * Math.min(distance, cap);
}

/** The lag `seconds` later, with the spring pulling the row back to its place. */
export function springBack(lag: Lag, seconds: number, pull: Spring = ROW_SPRING): Lag {
  const { stiffness, damping } = pull;
  let { offset, speed } = lag;
  let left = seconds;
  while (left > 0) {
    const step = Math.min(left, LONGEST_STEP_S);
    speed += (-stiffness * offset - damping * speed) * step;
    offset += speed * step;
    left -= step;
  }
  return { offset, speed };
}

function resting(lag: Lag): boolean {
  return Math.abs(lag.offset) < 0.1 && Math.abs(lag.speed) < 2;
}

/**
 * What moves in a row, and where its own styles already put it. A part with `lined` is not moved
 * itself: it is told the lag in `--zobel-lag`, and `motion.css` moves what is in it.
 */
interface Part {
  element: HTMLElement;
  base: number;
  lined: boolean;
  bubble?: boolean;
}

interface Row {
  top: number;
  height: number;
  parts: Part[];
  lag: Lag;
  shown: number;
  compression: number;
}

const MOVED = ':scope > .message-content, :scope > .sender-avatar-button, :scope > .avatar-root';
/** Lines across the chat: the day, "new messages" and "read up to here". */
const LINED = '.date-divider, .unread, .read-marker';

/**
 * Only what is inside the elements of a row moves. The timeline measures each row and the first
 * element in it, and would be misled if those were not where it put them. So a message moves its
 * bubble and the sender's picture, a line about the room (who joined, what was renamed) all that
 * is in it, and a line across the chat is told the lag, since the rules left and right of its
 * text are no elements a script could move.
 */
function partsOf(row: Element): Part[] {
  const parts: Part[] = [];
  for (const child of row.children) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.matches(LINED)) {
      parts.push({ element: child, base: 0, lined: true });
      continue;
    }
    const moved = child.matches('.message:not(.event-row)') ? MOVED : ':scope > *';
    for (const element of child.querySelectorAll<HTMLElement>(moved)) {
      // Sable nudges the sender's picture with `translate` itself; the lag comes on top of that.
      const own = getComputedStyle(element).translate;
      const base = own === 'none' ? 0 : Number.parseFloat(own.split(' ')[1] ?? '0');
      parts.push({
        element,
        base: Number.isFinite(base) ? base : 0,
        lined: false,
        bubble: element.matches('.layout-bubble > .message-content'),
      });
    }
  }
  return parts;
}

/**
 * Where each row is drawn, given how far each lags, top to bottom. Rows lag by different amounts,
 * which may pull them apart but must not push them into each other: a row is held where it would
 * come closer than `squeeze` pixels to its neighbour on the side of the finger.
 */
export function withoutOverlap(
  lags: readonly number[],
  nearest: number,
  squeeze: number
): number[] {
  const shown = [...lags];
  for (let index = nearest + 1; index < shown.length; index += 1) {
    shown[index] = Math.max(shown[index] ?? 0, (shown[index - 1] ?? 0) - squeeze);
  }
  for (let index = nearest - 1; index >= 0; index -= 1) {
    shown[index] = Math.min(shown[index] ?? 0, (shown[index + 1] ?? 0) + squeeze);
  }
  return shown;
}

/** Rows may come this much closer to each other than the timeline laid them out. */
const SQUEEZE_PX = 2;

/**
 * Messages, and the lines between them, that swing along when the chat is scrolled fast (Appearance → "Messages swing when
 * scrolling"): each stays a little behind the scroll, more the further it is from the finger, and
 * a spring pulls it back. For the scrolling element of `TimelineList.svelte`.
 *
 * The browser scrolls the list by itself and this runs a frame behind it, on the same thread
 * that builds the messages. On a busy phone the swing can therefore stutter, which is why it can
 * be made weaker or switched off. To add as little to that thread's work as it can, a frame only
 * writes: the positions it needs are read when the browser has just worked them out anyway, in
 * the resize observer and in the scroll event before anyone has changed the page.
 */
export const messagePhysics: Attachment<HTMLElement> = (viewport) => {
  const strength = preferences.messagePhysics;
  if (!preferences.zobelMotion || strength === 'off') return;
  const list = viewport.querySelector('.window-rows');
  if (!list) return;

  /** The rows with something to move. One without takes no part: held in its place it would
      hold back the rows beyond it, which may not come closer to a neighbour than `SQUEEZE_PX`. */
  let swinging: Row[] = [];
  let known = new Map<Element, Row>();
  let listTop = 0;
  let viewTop = 0;
  let view = viewport.clientHeight;
  let top = viewport.scrollTop;
  /** Set when the list changed and has not been measured since. */
  let stale = true;
  let staleAt = -Infinity;
  // Capture real motion before the virtual timeline replaces or repositions
  // rows. A resize can change the baseline but cannot erase a queued impact.
  let pending = 0;
  let impact = 0;
  let velocity = 0;
  let finger: number | null = null;
  let frame = 0;
  let lastTime = 0;
  let scrolledAt = -Infinity;
  let end = viewport.scrollHeight - view;
  let touching = false;
  /** When the list last moved because of a finger or a wheel, a glide after them included. */
  let drivenAt = -Infinity;

  /** Only rows still in the window need to be kept until the swing ends. */
  const moved = new Set<Row>();

  const reset = (row: Row): void => {
    row.shown = 0;
    for (const { element, lined, bubble } of row.parts) {
      if (bubble && row.compression) element.style.scale = '';
      if (lined) element.style.removeProperty('--zobel-lag');
      else element.style.translate = '';
    }
    row.compression = 0;
  };

  const measure = (): void => {
    const next = new Map<Element, Row>();
    swinging = [];
    viewTop = viewport.getBoundingClientRect().top;
    view = viewport.clientHeight;
    top = viewport.scrollTop;
    end = viewport.scrollHeight - view;
    listTop = list.getBoundingClientRect().top - viewTop + top;
    for (const element of list.children) {
      if (!(element instanceof HTMLElement)) continue;
      // Keep the very same row in moved. A copy would lose the write back to zero and
      // leave one more set of styles to clear for every measurement during a long fling.
      const row = known.get(element) ?? {
        top: 0,
        height: 0,
        parts: partsOf(element),
        lag: AT_REST,
        shown: 0,
        compression: 0,
      };
      row.top = element.offsetTop;
      row.height = element.offsetHeight;
      next.set(element, row);
      if (row.parts.length > 0) swinging.push(row);
    }
    for (const [element, row] of known) {
      if (!next.has(element) && moved.delete(row)) reset(row);
    }
    known = next;
    stale = false;
  };

  // A message that is moved for the first time, or no longer at all, makes the browser lay the
  // row out again. So a row keeps its `translate` while the list is in motion, also at nought,
  // and all of them give it up together at the end.
  // Written in half pixels: a change of a tenth of one is nothing anyone sees, and every write
  // makes the browser style the message anew. Written every frame for some thirty messages, that
  // was most of what a frame of swinging cost on a phone.
  const show = (row: Row, offset: number, quality: number): void => {
    const rounded = Math.round(offset * 2) / 2;
    // Use the spring's existing displacement. Limit the squeeze to four pixels
    // even for tall media, and quantize it to avoid a style write every frame.
    const compression =
      quality < 2
        ? 0
        : Math.floor(Math.min(quality === 3 ? 6 : 3, Math.abs(rounded) / 3, 800 / row.height));
    const changed = compression !== row.compression;
    if (rounded === row.shown && !changed) return;
    row.compression = compression;
    row.shown = rounded;
    moved.add(row);
    for (const { element, base, lined, bubble } of row.parts) {
      if (bubble && changed)
        element.style.scale = compression ? '1 ' + String(1 - compression * 0.005) : '';
      if (lined) element.style.setProperty('--zobel-lag', `${String(rounded)}px`);
      else element.style.translate = `0 ${String(base + rounded)}px`;
    }
  };

  // While the messages swing, the bar of actions a pointer over a message shows is hidden
  // (`motion.css`). It belongs to the message under the pointer, which is where the swing is
  // held still, and it went from message to message at the pointer's height while the others
  // swung around it, as if it took no part.
  const markSwinging = (on: boolean): void => {
    if (on === 'zobelSwinging' in viewport.dataset) return;
    if (on) viewport.dataset.zobelSwinging = '';
    else delete viewport.dataset.zobelSwinging;
  };

  const rest = (): void => {
    pending = impact = velocity = 0;
    markSwinging(false);
    for (const row of swinging) row.lag = AT_REST;
    for (const row of moved) reset(row);
    moved.clear();
  };

  const step = (now: number): void => {
    frame = 0;
    if (shouldReduceMotion()) {
      rest();
      return;
    }
    const seconds = clamp((now - lastTime) / 1000, 0, LONGEST_FRAME_S);
    lastTime = now;
    // Rows came or went: the resize observer measures them once the browser has laid them out,
    // which costs nothing then. Measured here, before that, the browser would lay the chat out
    // for it alone. Only a change the observer misses, the list keeping its size, is measured
    // here, once it has had a frame to come.
    if (stale) {
      if (now - staleAt < STALE_WAIT_MS) {
        frame = requestAnimationFrame(step);
        return;
      }
      measure();
    }

    // A faster device can afford more effects, but the larger swing is opt-in.
    // Keep the spring consistent when Auto promotes rendering to the top tier.
    const level = preferences.elasticScroll ? liveQuality() : 0;
    const quality = level === 3 && preferences.liveChatQuality === 'auto' ? 2 : level;
    const scrolled = pending;
    const approach = impact;
    pending = impact = 0;
    const from = finger ?? view / 2;
    // The scroll itself keeps this going: a frame that sees no movement must not end it, or the
    // next one would start over with nothing to compare its position to.
    let moving = now - scrolledAt < STILL_SCROLLING_MS;
    let nearest = 0;
    let closest = Infinity;
    const lags = swinging.map((row, index) => {
      const centre = listTop + row.top + row.height / 2 - top;
      // Only what is on the screen, and a little beyond, swings: what is further off would be
      // moved for nobody to see (once, half a screen either way and more were).
      if (centre < -view * SWING_MARGIN || centre > view * (1 + SWING_MARGIN)) {
        row.lag = AT_REST;
        return 0;
      }
      const distance = centre - from;
      if (Math.abs(distance) < closest) {
        closest = Math.abs(distance);
        nearest = index;
      }
      const pushed =
        scrolled === 0 ? row.lag : scrollLag(row.lag, scrolled, distance, strength, quality);
      row.lag = springBack(
        approach
          ? {
              offset: pushed.offset,
              speed: impactSpeed(pushed.offset, approach, strength, quality),
            }
          : pushed,
        seconds,
        PROFILES[quality].pull
      );
      if (resting(row.lag)) row.lag = scrolled === 0 ? AT_REST : row.lag;
      else moving = true;
      return row.lag.offset;
    });
    const shown = withoutOverlap(lags, nearest, SQUEEZE_PX);
    // A translated last message can extend scrollHeight and turn a real
    // landing into an apparent resize. Keep it inside the existing footer,
    // carrying the same spacing constraint back through its neighbours.
    const last = swinging.at(-1);
    if (last) {
      let room = Math.max(0, Math.floor(end + view - listTop - last.top - last.height));
      for (let i = shown.length - 1; i >= 0 && shown[i] > room; i--) {
        shown[i] = room;
        room += SQUEEZE_PX;
      }
    }
    swinging.forEach((row, index) => {
      show(row, shown[index] ?? 0, quality);
    });
    if (moving) {
      if (moved.size > 0) markSwinging(true);
      frame = requestAnimationFrame(step);
    } else rest();
  };

  // Before the timeline's own listener, which changes the page: here the position costs nothing.
  //
  // Only a scroll that a finger or a wheel made, or the glide after them, moves the messages.
  // The app scrolls the chat too: when it takes rows it no longer needs out of the list, a
  // moment after a glide, and puts the position right; when the list grows at its end and it
  // keeps the newest message in view. Taken for a scroll, that made every message jump down and
  // back up again after the chat had come to rest.
  const scrolled = (event: Event): void => {
    if (event.target !== viewport) return;
    const now = performance.now();
    const height = viewport.scrollHeight - viewport.clientHeight;
    const driven = touching || now - drivenAt < STILL_GLIDING_MS;
    const before = top;
    top = viewport.scrollTop;
    const delta = top - before;
    const resized = height !== end;
    end = height;
    // Virtual-window corrections can change both height and scrollTop.
    // They neither add an impulse nor interrupt a return already in flight.
    if (!driven || resized || !delta) return;
    if (Math.abs(delta) > view * 0.9 || shouldReduceMotion()) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      rest();
      return;
    }
    drivenAt = now;
    const elapsed = now - scrolledAt;
    const previous = elapsed < SPEED_WINDOW_MS && velocity * delta > 0 ? velocity : 0;
    velocity =
      (delta * 1000) / (elapsed > 0 && elapsed < SPEED_WINDOW_MS ? Math.max(8, elapsed) : 24);
    scrolledAt = now;
    pending += delta;
    const landed = (top <= 1 && before > 1) || (top >= end - 1 && before < end - 1);
    if (landed) impact = Math.abs(previous) > Math.abs(velocity) ? previous : velocity;
    else if (top > 1 && top < end - 1) impact = 0;
    // edgeStretch sees this event after the capture phase. Give a one-frame
    // fling a single owner even if the spring hasn't drawn its first frame yet.
    if (landed && swinging.length) markSwinging(true);
    if (frame !== 0) return;
    lastTime = now;
    frame = requestAnimationFrame(step);
  };

  // A virtual row can leave the document before the finger lifts. The last event
  // still goes to the original target, even when it no longer bubbles to the viewport.
  let contact: EventTarget | null = null;
  const release = (): void => {
    contact?.removeEventListener('touchend', touched as EventListener);
    contact?.removeEventListener('touchcancel', touched as EventListener);
    contact = null;
  };
  function touched(event: TouchEvent): void {
    const touch = event.touches.item(0);
    touching = touch !== null;
    if (!touch) {
      release();
      return;
    }
    if (event.type === 'touchstart') {
      release();
      contact = event.target;
      contact?.addEventListener('touchend', touched as EventListener, { passive: true });
      contact?.addEventListener('touchcancel', touched as EventListener, { passive: true });
    }
    finger = touch.clientY - viewTop;
    drivenAt = performance.now();
  }
  const wheeled = (event: WheelEvent): void => {
    finger = event.clientY - viewTop;
    drivenAt = performance.now();
  };

  const changed = new MutationObserver(() => {
    if (!stale) staleAt = performance.now();
    stale = true;
  });
  changed.observe(list, { childList: true });
  // Runs right after the browser has laid the page out, so measuring here asks for nothing extra.
  const resized = new ResizeObserver(measure);
  resized.observe(list);
  resized.observe(viewport);

  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  viewport.addEventListener('touchstart', touched, { passive: true });
  viewport.addEventListener('touchmove', touched, { passive: true });
  viewport.addEventListener('wheel', wheeled, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    changed.disconnect();
    resized.disconnect();
    document.removeEventListener('scroll', scrolled, { capture: true });
    viewport.removeEventListener('touchstart', touched);
    viewport.removeEventListener('touchmove', touched);
    release();
    viewport.removeEventListener('wheel', wheeled);
    rest();
  };
};
