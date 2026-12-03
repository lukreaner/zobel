import { on } from 'svelte/events';

import { clamp } from '#lib/clamp.js';
import { VELOCITY_THRESHOLD } from '#lib/ui/swipe-gesture.js';

import { motionOn } from './motion/on.js';
import { springPlan, SPRINGS } from './motion/spring.js';

/** How the strip of list and chat finishes its way once the finger lets go. */
export interface Settle {
  durationMs: number;
  easing: string;
  /** Whether the strip ends on the list; set by `settleAfterRelease`. */
  showsList?: boolean;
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
  return { durationMs: plan.durationMs, easing: plan.easing, showsList };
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
    // A swipe from the chat to the list: the list slides in first, and the app goes back once it
    // has arrived (`slideToList`). Sable's own end of the swipe would go back at once, which on
    // a slow phone stopped the slide halfway, so it does not get this touchend.
    if (
      event.type === 'touchend' &&
      settle.showsList === true &&
      !track.classList.contains('open') &&
      motionOn()
    ) {
      const slid = slideToList(track, settle);
      const viewport = track.parentElement;
      if (slid && viewport) {
        event.stopPropagation();
        void slid.then(() => openListAfterSwipe(track, viewport));
        return;
      }
    }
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
 * Slides the strip from the chat to the list at once, in the browser's compositor, and resolves
 * once the list has arrived; null when there is nothing to slide. Either from where the back
 * gesture left it, at the gesture's speed, while Sable still holds it there (`back-gesture.ts`),
 * or, without a drag, from the chat itself (the back arrow, or a "back" the phone reports
 * without a gesture).
 *
 * Going back is work for the page: the chat is taken down and the list brought up to date. On a
 * slow phone that is a few hundred milliseconds, which stopped the slide halfway when it ran at
 * the same time. So whoever goes back waits for the promise: the slide is over first, and the
 * work happens while the list already stands still. The strip and the list behind it get a
 * transition to where they end up anyway, and the list's shadow fades. Sable then sets the same
 * place (lets go of its drag, or opens the list), and once both are done the strip is handed back
 * to the stylesheet.
 */
export function slideToList(track: HTMLElement, settle: Settle): Promise<void> | null {
  const dragged = draggedOffset(track.style.transform) !== null;
  const panel = track.querySelector<HTMLElement>(':scope > .navigation-panel');
  if (!panel || handedOver.has(track)) return null;
  // Without a drag only a chat that covers the list slides, and only while nothing else moves it.
  if (
    !dragged &&
    (track.classList.contains('open') ||
      track.classList.contains('dragging') ||
      track.style.transform !== '')
  ) {
    return null;
  }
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
    // Without a drag the offset is this slide's own; Sable's open list has the same.
    if (!dragged) track.style.removeProperty('transform');
    shade.cancel();
    handedOver.delete(track);
  };
  // Sable lets go of a drag by taking its offset off the strip; without one, it opens the list.
  const letGo = (): boolean =>
    dragged ? track.style.transform === '' : track.classList.contains('open');
  const watch = new MutationObserver(() => {
    if (slid && letGo()) handBack();
  });
  watch.observe(track, { attributes: true, attributeFilter: ['style', 'class'] });
  const timer = setTimeout(handBack, settle.durationMs + LONGEST_WAIT_MS);
  return shade.finished.then(
    () => {
      slid = true;
      // The strip is where the list shows. Sable keeps the list inert for as long as the strip's
      // transition lasts once it opens the list (`MobileNavDrawer.svelte`), which here would be
      // the whole slide over again: with none, the list takes taps at once. It goes with the
      // rest once Sable has the strip back (`handBack`).
      track.style.transition = 'none';
      if (letGo()) handBack();
    },
    () => {}
  );
}

/** Resolves once Sable shows the list (`.open`), or after `waitMs` at the latest. */
function whenOpen(track: HTMLElement, waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (track.classList.contains('open')) {
      resolve();
      return;
    }
    const done = (): void => {
      watch.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const watch = new MutationObserver(() => {
      if (track.classList.contains('open')) done();
    });
    watch.observe(track, { attributes: true, attributeFilter: ['class'] });
    const timer = setTimeout(done, waitMs);
  });
}

/**
 * What Sable does at the end of a swipe to the list, after the slide: it opens the list, and the
 * swipe it still follows is cancelled, so that it lets go of the strip where it already is.
 */
async function openListAfterSwipe(track: HTMLElement, viewport: HTMLElement): Promise<void> {
  // Loaded here: room-navigation.ts itself uses this module.
  const { setMobileDrawerOpen } = await import('#lib/features/room/room-navigation.js');
  setMobileDrawerOpen(true);
  await whenOpen(track, LONGEST_WAIT_MS);
  viewport.dispatchEvent(new TouchEvent('touchcancel', { bubbles: true, cancelable: true }));
}

/**
 * Leaves the chat for the list the way a native app does: the list slides in first, and `go`,
 * which goes back, runs once it has arrived. False where Zobel's motion is off or no chat covers
 * the list; then the caller goes back as Sable would.
 */
export function leaveChatSliding(go: () => void): boolean {
  if (!motionOn()) return false;
  const track = document.querySelector<HTMLElement>('.drawer-viewport > .drawer-track');
  if (!track || track.getClientRects().length === 0) return false;
  const plan = springPlan(SPRINGS.surface, Math.max(track.clientWidth / 2, 1), 0);
  const slid = slideToList(track, plan);
  if (!slid) return false;
  void slid.then(go);
  return true;
}
