import { tick } from 'svelte';

import { motionOn } from './on.js';
import { hasLeft } from './push-motion.js';
import { springPlan, SPRINGS } from './spring.js';

/**
 * What is on top follows the finger of Android's back gesture (the other half is
 * `ZobelBackGesture.kt`). Sable's pages already follow a finger that swipes them aside: the chat
 * over the list, a thread, a page of the settings. But on Android a swipe from the edge of the
 * screen belongs to the system, and the app only hears "back" when it is over.
 *
 * So the system's gesture is handed to those pages as the swipe they know: touch events made
 * here, at the place the system reports. Nothing new decides what happens. If the page takes
 * the swipe for a dismissal when the finger lifts, it goes the way it goes for any swipe, and
 * the back that the system then reports is already done. If it does not, or nothing on top can
 * be swiped, that back goes the way it always went.
 */

interface Gesture {
  target: HTMLElement;
  /** Where the made-up finger went down, and the system's first place. */
  startX: number;
  startY: number;
  firstX: number;
  x: number;
  sign: 1 | -1;
  /** How fast the page was last moving out, in pixels per millisecond. */
  velocity: number;
  movedAt: number;
}

declare global {
  interface Window {
    __zobelBack?: {
      start: (edge: number, x: number, y: number, progress: number) => void;
      move: (edge: number, x: number, y: number, progress: number) => void;
      cancel: () => void;
      end: (back: () => void) => boolean;
    };
  }
}

/** The pages that can be swiped away, topmost first. */
const SWIPED = [
  '.dialog-content-settings[data-state="open"] .settings-content',
  '.dialog-content-settings[data-state="open"] .settings-nav-paged',
  '.thread-view:not(.side-panel)',
  '.drawer-viewport',
] as const;
/** While one of these is open, back closes it, and nothing below may move. */
const ON_TOP =
  '.dialog-content[data-state="open"], .menu-surface[data-state="open"], .zobel-focus, .viewer';

function swipeable(): HTMLElement | null {
  for (const selector of SWIPED) {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element || element.getClientRects().length === 0) continue;
    if (selector === '.drawer-viewport') {
      // Only a chat on top of the list goes back to it this way.
      const track = element.querySelector(':scope > .drawer-track');
      if (!track || track.classList.contains('open')) return null;
      if (getComputedStyle(track).width === getComputedStyle(element).width) return null;
    }
    return element;
  }
  return null;
}

function blocked(target: HTMLElement): boolean {
  for (const top of document.querySelectorAll(ON_TOP)) {
    if (!top.contains(target)) return true;
  }
  return false;
}

function send(
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  gesture: Gesture
): void {
  const touch = new Touch({
    identifier: 7001,
    target: gesture.target,
    clientX: gesture.x,
    clientY: gesture.startY,
    pageX: gesture.x,
    pageY: gesture.startY,
    screenX: gesture.x,
    screenY: gesture.startY,
  });
  const down = type === 'touchstart' || type === 'touchmove';
  gesture.target.dispatchEvent(
    new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      touches: down ? [touch] : [],
      targetTouches: down ? [touch] : [],
      changedTouches: [touch],
    })
  );
}

let gesture: Gesture | undefined;

/** Starts listening for the system's back gesture. */
export function followBackGesture(): () => void {
  if (typeof Touch !== 'function' || typeof TouchEvent !== 'function') return () => {};

  window.__zobelBack = {
    start: (_edge, x, y) => {
      gesture = undefined;
      if (!motionOn()) return;
      const target = swipeable();
      if (!target || blocked(target)) return;
      const sign = getComputedStyle(target).direction === 'rtl' ? -1 : 1;
      const rect = target.getBoundingClientRect();
      const startX = sign > 0 ? rect.left + 24 : rect.right - 24;
      gesture = {
        target,
        startX,
        startY: Math.min(Math.max(y, rect.top + 1), rect.bottom - 1),
        firstX: x,
        x: startX,
        sign,
        velocity: 0,
        movedAt: performance.now(),
      };
      send('touchstart', gesture);
    },
    move: (_edge, x) => {
      if (!gesture) return;
      // From either edge the page leaves toward the end of the line, by as far as the finger went.
      const next = gesture.startX + gesture.sign * Math.abs(x - gesture.firstX);
      const now = performance.now();
      if (now > gesture.movedAt) {
        gesture.velocity = (gesture.sign * (next - gesture.x)) / (now - gesture.movedAt);
        gesture.movedAt = now;
      }
      gesture.x = next;
      send('touchmove', gesture);
    },
    cancel: () => {
      if (!gesture) return;
      const current = gesture;
      gesture = undefined;
      send('touchcancel', current);
    },
    end: endBackGesture,
  };

  return () => {
    delete window.__zobelBack;
    gesture = undefined;
  };
}

/** A flick: so short that the page hardly moves under it, and fast enough to count as one. */
const FLICK = { px: 12, ms: 24 };

/**
 * A back that no gesture announced: the back button, or a system that does not report the
 * gesture while it is under way. A page of the settings was then gone in one step, since Sable
 * only lets it slide away for its own arrow and a swipe. Here it gets the shortest of swipes,
 * and leaves the way it does for a finger. True if it did, so that `back` is not needed.
 */
function leaveUnannounced(back: () => void): boolean {
  if (!motionOn() || typeof Touch !== 'function' || typeof TouchEvent !== 'function') return false;
  const target = document.querySelector<HTMLElement>(
    '.dialog-content-settings[data-state="open"] .settings-shell.paged .settings-content'
  );
  if (!target || target.getClientRects().length === 0 || blocked(target)) return false;
  const sign = getComputedStyle(target).direction === 'rtl' ? -1 : 1;
  const rect = target.getBoundingClientRect();
  const startX = sign > 0 ? rect.left + 24 : rect.right - 24;
  const flick: Gesture = {
    target,
    startX,
    startY: rect.top + rect.height / 2,
    firstX: startX,
    x: startX,
    sign,
    velocity: 0,
    movedAt: performance.now(),
  };
  send('touchstart', flick);
  setTimeout(() => {
    flick.x = startX + sign * FLICK.px;
    send('touchmove', flick);
    hasLeft(target);
    send('touchend', flick);
    if (!hasLeft(target)) back();
  }, FLICK.ms);
  return true;
}

/** A page of Sable's `SwipeBack` takes a swipe of this many pixels for a dismissal. */
const SURE_SWIPE = 72;

function settled(): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      window.removeEventListener('popstate', done);
      void tick().then(resolve);
    };
    const timer = setTimeout(done, 300);
    window.addEventListener('popstate', done, { once: true });
  });
}

/**
 * The back gesture is over and the system reports "back". For Sable's handler of that
 * (`android-back.ts`), which passes what it would do as `back`: true if a page was following
 * the gesture, which then ends here.
 *
 * A thread or a page of the settings is let go like any swipe, far enough out to count as one,
 * and closes the way it does for a finger; `back` only runs should it not. For the chat over
 * the list `back` runs whatever the swipe looked like, so that the app and the system agree on
 * what "back" did. The strip is let go once the list is the page to show, and slides on from
 * where the finger left it, at the finger's speed.
 */
export function endBackGesture(back: () => void): boolean {
  const current = gesture;
  gesture = undefined;
  if (!current) return leaveUnannounced(back);
  if (current.target.matches('.drawer-viewport')) {
    back();
    void settled().then(() => {
      send('touchcancel', current);
      // Sable lets the strip go a frame later. Until then, say how it finishes: `drawer-motion.ts`
      // has just taken the cancelled touch for a finger at rest.
      const track = current.target.querySelector<HTMLElement>(':scope > .drawer-track');
      if (!track) return;
      const left = current.target.clientWidth - Math.abs(current.x - current.startX);
      const plan = springPlan(SPRINGS.surface, Math.max(left, 1), current.velocity);
      track.style.setProperty('--zobel-slide-ms', `${String(plan.durationMs)}ms`);
      track.style.setProperty('--zobel-slide-ease', plan.easing);
    });
    return true;
  }
  if (Math.abs(current.x - current.startX) < SURE_SWIPE) {
    current.x = current.startX + current.sign * SURE_SWIPE;
    send('touchmove', current);
  }
  hasLeft(current.target);
  send('touchend', current);
  if (!hasLeft(current.target)) back();
  return true;
}
