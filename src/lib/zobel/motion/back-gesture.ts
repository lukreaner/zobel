import { page } from '$app/state';
import { tick } from 'svelte';

import { afterNextPaint } from '#lib/ui/after-paint.js';

import { leaveChatSliding, slideToList, whenOpen } from '../drawer-motion.js';
import { threadOverList } from '../thread-over-list.js';

import { motionOn } from './on.js';
import { scrollDrawer } from './scroll-drawer.svelte.js';
import { scrollPages } from './scroll-pages.svelte.js';
import { hasLeft } from './push-motion.js';
import { springPlan, SPRINGS } from './spring.js';

type ScrollFollower = NonNullable<ReturnType<typeof scrollDrawer>>;
type PagesFollower = NonNullable<ReturnType<typeof scrollPages>>;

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
 *
 * The finger that makes the gesture is on the page too: it went down at the edge and moved a
 * little before the system took the gesture for its own, and the page hears of that as a touch
 * that was cancelled. Sable's pages know one finger at a time, so that cancellation, coming
 * late, would end the swipe made here. The finger is therefore cut off when the gesture is
 * announced: the page is told at once that it is gone, and hears nothing more of it.
 */

interface Gesture {
  target: HTMLElement;
  /** The strip is a scroll, which the gesture moves itself (`scroll-drawer.svelte.ts`). */
  scrolled?: ScrollFollower;
  /** A page over another as a scroll, as a thread over its chat (`scroll-pages.svelte.ts`). */
  pages?: PagesFollower;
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
    /** `ZobelBackGesture.kt`: asked to listen once the page can be told. */
    __zobelBackNative?: { ready: () => void };
  }
}

/**
 * What the system has told of its back gestures since the app started. Shown on Settings →
 * About, because whether a phone announces the gesture at all can only be seen on that phone.
 */
export interface BackGestureSeen {
  /** Gestures the system announced while they were under way. */
  announced: number;
  /** Of those, the ones a page went along with. */
  followed: number;
  /** Places of the finger reported during them. */
  moves: number;
  /** Times the system said "back". */
  ended: number;
  /** What became of the gesture announced last. */
  last: 'followed' | 'nothing' | 'covered' | 'off' | null;
}

const seen: BackGestureSeen = { announced: 0, followed: 0, moves: 0, ended: 0, last: null };

/**
 * Tells "Measure motion" (`motion-recorder/`) when a back gesture starts, is cancelled or ends,
 * and when the chat over the list slides away after it.
 */
export const backGestureEvents = new EventTarget();

function told(type: 'start' | 'cancel' | 'end' | 'slide'): void {
  backGestureEvents.dispatchEvent(new Event(type));
}

/** Null as long as there was no back at all, as on anything but Android. */
export function backGestureSeen(): BackGestureSeen | null {
  return seen.announced + seen.ended > 0 ? { ...seen } : null;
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
    // A thread from the list goes back to it with its chat, which the strip carries.
    if (selector === '.thread-view:not(.side-panel)' && threadOverList()) continue;
    if (selector === '.drawer-viewport') {
      // Tabs and deep links also use the strip. Only preview the list if Back
      // actually returns there, as for a back without an announced gesture.
      const drawer = scrollDrawer();
      if (!backLeadsToList() || (drawer && !drawer.coversList)) return null;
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

type Sent = Pick<Gesture, 'target' | 'x' | 'startY'>;

function send(type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', gesture: Sent): void {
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
/** Where a real finger is down, and whether the page has been told that it is gone. */
let finger: Sent | undefined;
let cutOff = false;

/** Before anything else on the page hears of a real finger. */
function watchFinger(event: TouchEvent): void {
  if (!event.isTrusted) return;
  const first = event.type === 'touchstart' && event.touches.length === 1;
  if (first) cutOff = false;
  if (cutOff) event.stopImmediatePropagation();
  const touch = event.touches.item(0);
  if (!touch) {
    finger = undefined;
    cutOff = false;
  } else if (first && event.target instanceof HTMLElement) {
    finger = { target: event.target, x: touch.clientX, startY: touch.clientY };
  }
}

function cutOffFinger(): void {
  if (!finger || cutOff) return;
  cutOff = true;
  if (finger.target.isConnected) send('touchcancel', finger);
}

/** Starts listening for the system's back gesture. */
export function followBackGesture(): () => void {
  if (typeof Touch !== 'function' || typeof TouchEvent !== 'function') return () => {};

  const types = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
  for (const type of types) window.addEventListener(type, watchFinger, { capture: true });

  window.__zobelBack = {
    start: (_edge, x, y) => {
      gesture = undefined;
      seen.announced += 1;
      told('start');
      seen.last = 'off';
      if (!motionOn()) return;
      const target = swipeable();
      seen.last = target ? 'covered' : 'nothing';
      if (!target || blocked(target)) return;
      seen.last = 'followed';
      seen.followed += 1;
      cutOffFinger();
      const pages = target.matches('.thread-view, .settings-content') ? scrollPages() : null;
      if (pages?.covers) {
        pages.beginFollow();
        gesture = {
          target,
          pages,
          startX: x,
          startY: y,
          firstX: x,
          x,
          sign: 1,
          velocity: 0,
          movedAt: performance.now(),
        };
        return;
      }
      const scrolled = target.matches('.drawer-viewport') ? scrollDrawer() : null;
      if (scrolled) {
        scrolled.beginFollow();
        gesture = {
          target,
          scrolled,
          startX: x,
          startY: y,
          firstX: x,
          x,
          sign: 1,
          velocity: 0,
          movedAt: performance.now(),
        };
        return;
      }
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
      seen.moves += 1;
      if (!gesture) return;
      // From either edge the page leaves toward the end of the line, by as far as the finger went.
      const next = gesture.startX + gesture.sign * Math.abs(x - gesture.firstX);
      const now = performance.now();
      if (now > gesture.movedAt) {
        gesture.velocity = (gesture.sign * (next - gesture.x)) / (now - gesture.movedAt);
        gesture.movedAt = now;
      }
      gesture.x = next;
      if (gesture.scrolled) gesture.scrolled.follow(Math.abs(x - gesture.firstX));
      else if (gesture.pages) gesture.pages.follow(Math.abs(x - gesture.firstX));
      else send('touchmove', gesture);
    },
    cancel: () => {
      told('cancel');
      if (!gesture) return;
      const current = gesture;
      gesture = undefined;
      if (current.scrolled) current.scrolled.cancelFollow();
      else if (current.pages) current.pages.cancelFollow();
      else send('touchcancel', current);
    },
    end: endBackGesture,
  };
  // Only now can the gesture be told to the page, and whoever asks last is the one Android asks.
  window.__zobelBackNative?.ready();

  return () => {
    for (const type of types) window.removeEventListener(type, watchFinger, { capture: true });
    delete window.__zobelBack;
    gesture = undefined;
    finger = undefined;
    cutOff = false;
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
/**
 * Whether going back from here shows the list under the chat: the chat was opened over it
 * (Sable's `mobileDrawerBack`, see `setMobileDrawerOpen` in room-navigation.ts).
 */
function backLeadsToList(): boolean {
  if (typeof document === 'undefined') return false;
  if (!document.querySelector('.drawer-viewport > .drawer-track:not(.open)')) return false;
  // A thread opened in the chat is what back closes, and the chat stays.
  if (document.querySelector('.thread-view:not(.side-panel)') && !threadOverList()) return false;
  const state = page.state as { mobileDrawer?: string; mobileDrawerBack?: boolean };
  return state.mobileDrawerBack === true && state.mobileDrawer !== 'open';
}

function leaveUnannounced(back: () => void): boolean {
  // An open menu, dialog or picture is what back closes (overlay-back.svelte.ts), at once and
  // nothing below it: the chat slid away under a pressed message's menu, which stayed on the list.
  if (document.querySelector(ON_TOP)) return false;
  // A page over another as a scroll glides back first.
  const pages = scrollPages();
  if (pages?.covers) {
    pages.back(back);
    return true;
  }
  // A "back" without a gesture from a chat over the list: the list slides in first.
  if (backLeadsToList() && leaveChatSliding(back)) return true;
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

/** Until the app has gone back, or `waitMs` at most. */
function settled(waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      window.removeEventListener('popstate', done);
      void tick().then(resolve);
    };
    const timer = setTimeout(done, waitMs);
    window.addEventListener('popstate', done, { once: true });
  });
}

/**
 * How long the chat over the list waits for the app to have gone back before Sable lets go of
 * the strip. Letting go earlier would send the strip back to the chat; the slide itself does not
 * wait for it (`slideToList`), so on a busy phone this may be long.
 */
const LIST_SHOWN_MS = 1500;

/** How many times faster than its spring the chat leaves for the list after the back gesture. */
const BACK_PACE = 2;
/** After a pause the finger is at rest, even if its last move was fast. */
const VELOCITY_MAX_AGE_MS = 100;

/**
 * The back gesture is over and the system reports "back". For Sable's handler of that
 * (`android-back.ts`), which passes what it would do as `back`: true if a page was following
 * the gesture, which then ends here.
 *
 * A thread or a page of the settings is let go like any swipe, far enough out to count as one,
 * and closes the way it does for a finger; `back` only runs should it not. For the chat over
 * the list `back` runs whatever the swipe looked like, so that the app and the system agree on
 * what "back" did. The strip slides on at once from where the finger left it, at the finger's
 * speed (`slideToList`), and Sable is let go of it once the list is the page to show.
 */
export function endBackGesture(back: () => void): boolean {
  const current = gesture;
  gesture = undefined;
  seen.ended += 1;
  told('end');
  if (!current) return leaveUnannounced(back);
  if (performance.now() - current.movedAt > VELOCITY_MAX_AGE_MS) current.velocity = 0;
  // The strip as a scroll goes on to the list, and the app goes back once it is there.
  // A page over another as a scroll glides back, and the app goes back once it is there.
  if (current.pages) {
    current.pages.back(back, Math.max(current.velocity, 0), BACK_PACE);
    told('slide');
    return true;
  }
  if (current.scrolled) {
    current.scrolled.toList(back, Math.max(current.velocity, 0), BACK_PACE);
    told('slide');
    return true;
  }
  if (current.target.matches('.drawer-viewport')) {
    let slid: Promise<boolean> | null = null;
    const track = current.target.querySelector<HTMLElement>(':scope > .drawer-track');
    if (track) {
      const left = current.target.clientWidth - Math.abs(current.x - current.startX);
      const plan = springPlan(SPRINGS.surface, Math.max(left, 1), current.velocity);
      // Twice the spring's pace: a gesture the system has already taken for "back" is done,
      // and the chat leaving at the spring's own pace felt slow after it.
      // Going back is work for the page, which stopped the slide halfway on a slow phone when
      // it ran at the same time: it waits for the list to have arrived (`slideToList`). Sable
      // still follows the system's gesture here, so no finger may stop the slide.
      slid = slideToList(
        track,
        { durationMs: Math.round(plan.durationMs / BACK_PACE), easing: plan.easing },
        { go: back, interruptible: false }
      );
      told('slide');
    }
    // Where nothing slides, the frame that ends the gesture is drawn first.
    if (!slid) afterNextPaint(back);
    // From a thread over the list, the app goes back twice: the thread, then the chat.
    const shown = track ? whenOpen(track, LIST_SHOWN_MS) : settled(LIST_SHOWN_MS);
    void shown.then(() => {
      send('touchcancel', current);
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
