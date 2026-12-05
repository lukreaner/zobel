import { tick } from 'svelte';
import type { TransitionConfig } from 'svelte/transition';

import { motionOn } from './on.js';
import { restTime, springAt, springPlan, SPRINGS, type Plan } from './spring.js';

/**
 * What Zobel adds to pages that cover another and are swiped away to the side: a thread over
 * its chat, a page of the settings over their list (Sable's `SwipeBack`), and the panels that
 * come in over a chat (`panelIn`, `panelOut`). A page let go of carries on at the finger's
 * speed, and the page behind, which stays back a little and is dimmed while it is covered,
 * comes forward with the finger. `motion.css` draws both from the properties set here.
 * Everything does nothing while `motionOn()` is false.
 */

/** The page a covering page lies on: in Sable's markup, the element just before it. */
function behind(page: Element): HTMLElement | null {
  const previous = page.previousElementSibling;
  return previous instanceof HTMLElement ? previous : null;
}

function timed(element: HTMLElement, plan: Plan | null): void {
  if (plan === null) {
    element.style.removeProperty('--zobel-push-ms');
    element.style.removeProperty('--zobel-push-ease');
    return;
  }
  element.style.setProperty('--zobel-push-ms', `${String(plan.durationMs)}ms`);
  element.style.setProperty('--zobel-push-ease', plan.easing);
}

const unders = new WeakMap<Element, HTMLElement>();
const cleanups = new WeakMap<Element, ReturnType<typeof setTimeout>>();
/** A page that has left is taken away by Sable a moment after it is out of sight. */
const AFTER_LEAVING_MS = 300;

/**
 * On a phone the list of the settings is the settings' first page, and swiping it away closes
 * them. Sable moves the list alone; `motion.css` moves the whole of the settings instead, by
 * what is written onto them here.
 */
function wholeOf(page: Element): HTMLElement | null {
  if (!page.classList.contains('settings-nav-paged')) return null;
  return page.closest<HTMLElement>('.dialog-content-settings');
}

function clear(page: HTMLElement, under: HTMLElement | undefined): void {
  timed(page, null);
  const whole = wholeOf(page);
  if (whole) {
    timed(whole, null);
    whole.style.removeProperty('--zobel-dialog-shift');
    delete whole.dataset.zobelHeld;
  }
  if (!under) return;
  timed(under, null);
  under.style.removeProperty('--zobel-back-progress');
  delete under.dataset.zobelBehind;
}

/**
 * A finger holds `page`, `offset` pixels out of its place, which is `progress` of its way out
 * (0 covering, 1 gone).
 */
export function pushDragged(page: Element | null, offset: number, progress: number): void {
  if (!page || !motionOn()) return;
  const whole = wholeOf(page);
  if (whole) {
    clearTimeout(cleanups.get(page));
    whole.dataset.zobelHeld = '';
    whole.style.setProperty('--zobel-dialog-shift', `${offset.toFixed(1)}px`);
    return;
  }
  const under = behind(page);
  if (!under) return;
  clearTimeout(cleanups.get(page));
  unders.set(page, under);
  under.dataset.zobelBehind = 'held';
  under.style.setProperty('--zobel-back-progress', Math.min(Math.max(progress, 0), 1).toFixed(4));
}

/**
 * `page` goes the rest of its way, `distance` pixels, starting at `velocity` in pixels per
 * millisecond (toward where it is going being positive): out of sight if `leaves`, back over
 * the page behind if not. The time in milliseconds until it has arrived, or nothing while
 * Zobel's motion is off.
 */
export function pushReleased(
  page: Element | null,
  distance: number,
  velocity: number,
  leaves: boolean
): number | undefined {
  if (leaves && page) left = page;
  if (!(page instanceof HTMLElement) || !motionOn()) return undefined;
  const plan = springPlan(SPRINGS.surface, Math.max(distance, 1), velocity);
  timed(page, plan);
  const whole = wholeOf(page);
  if (whole) {
    timed(whole, plan);
    delete whole.dataset.zobelHeld;
    // Gone, the settings close and leave from where they are. Staying, they go back.
    if (!leaves) whole.style.setProperty('--zobel-dialog-shift', '0px');
  }
  clearTimeout(cleanups.get(page));
  cleanups.set(
    page,
    setTimeout(
      () => {
        clear(page, unders.get(page));
        unders.delete(page);
      },
      plan.durationMs + (leaves ? AFTER_LEAVING_MS : 0)
    )
  );
  // The page behind may only be put there by this very change.
  void tick().then(() => {
    const under = behind(page);
    if (!under) return;
    unders.set(page, under);
    timed(under, plan);
    // Read once, so that what follows is a change the browser animates.
    void getComputedStyle(under).translate;
    under.dataset.zobelBehind = 'let-go';
    under.style.setProperty('--zobel-back-progress', leaves ? '1' : '0');
  });
  return plan.arrivedMs;
}

let left: Element | null = null;

/** Whether `page` was the last to be sent away for good, asked once (`back-gesture.ts`). */
export function hasLeft(page: Element): boolean {
  const gone = left === page;
  left = null;
  return gone;
}

/** The page starts afresh, without what its last move left behind. */
export function pushSettled(page: Element | null): void {
  if (!(page instanceof HTMLElement)) return;
  clearTimeout(cleanups.get(page));
  clear(page, unders.get(page) ?? behind(page) ?? undefined);
  unders.delete(page);
}

/**
 * How something small pops up to be noticed, for Svelte's `scale`: a badge that appears. Nothing
 * while Zobel's motion is off.
 */
export function popFlight(): { duration: number; easing: (t: number) => number } | undefined {
  if (!motionOn()) return undefined;
  const seconds = restTime(SPRINGS.pop, 0, 0.01);
  return {
    duration: Math.round(seconds * 1000),
    easing: (t) => (t >= 1 ? 1 : springAt(SPRINGS.pop, t * seconds).value),
  };
}

/**
 * Gives a Svelte transition the pop spring of `popFlight` while Zobel's motion is on, so a badge
 * keeps Sable's own transition (which reads no layout) and only its timing changes.
 */
export function withPopSpring<P>(
  transition: (node: Element, params: P) => TransitionConfig
): (node: Element, params: P) => TransitionConfig {
  return (node, params) => {
    const config = transition(node, params);
    const flight = popFlight();
    return flight === undefined ? config : { ...config, ...flight };
  };
}

/**
 * How a panel that covers the chat comes in and goes: with the spring every other page moves
 * with, for Svelte's `fly`. Nothing while Zobel's motion is off.
 */
export function coverFlight(): { duration: number; easing: (t: number) => number } | undefined {
  if (!motionOn()) return undefined;
  const seconds = restTime(SPRINGS.surface);
  return {
    duration: Math.round(seconds * 1000),
    easing: (t) => (t >= 1 ? 1 : springAt(SPRINGS.surface, t * seconds).value),
  };
}
