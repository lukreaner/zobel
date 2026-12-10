import { on } from 'svelte/events';

import { clamp } from '#lib/clamp.js';
import { VELOCITY_THRESHOLD } from '#lib/ui/swipe-gesture.js';

import { motionOn } from './motion/on.js';
import { springPlan, SPRINGS } from './motion/spring.js';
import { scrollDrawer } from './motion/scroll-drawer.svelte.js';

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
    // A finger that stopped Zobel's slide and dragged nothing sends it on (`resumeAfterTap`).
    if (track && stoppedSlides.has(track) && !track.classList.contains('dragging')) {
      resumeAfterTap(track);
      return;
    }
    if (track) stoppedSlides.delete(track);
    // Sable marks the strip while it follows a finger; a plain tap or a scroll leaves it alone.
    if (!track?.classList.contains('dragging')) return;
    if (handedOver.has(track)) return;
    const offset = draggedOffset(track.style.transform);
    if (offset === null) return;
    const { sign, width } = drags.get(track) ?? measureDrag(track);
    const velocity = event.type === 'touchcancel' ? 0 : speedOf(samples);
    const settle = settleAfterRelease(offset, width, velocity, sign);
    // Dragged back to the chat after the list had been let answer on its way in: it goes back to
    // sleep, as Sable keeps it while the chat covers it.
    if (settle.showsList !== true && !track.classList.contains('open')) {
      const list = track.querySelector<HTMLElement>(':scope > .navigation-panel');
      if (list) list.inert = true;
    }
    // A swipe from the chat to the list: the list slides in first, and the app goes back once it
    // has arrived (`slideToList`). Sable's own end of the swipe would go back at once, which on
    // a slow phone stopped the slide halfway, so it does not get this touchend.
    if (
      event.type === 'touchend' &&
      settle.showsList === true &&
      !track.classList.contains('open') &&
      motionOn()
    ) {
      const viewport = track.parentElement;
      const slid =
        viewport && slideToList(track, settle, { go: () => openListAfterSwipe(track, viewport) });
      if (slid) {
        event.stopPropagation();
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
    catchDuringSlide(),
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

/** The slide to the list under way, which a finger can stop and a tap on the list waits for. */
interface Slide {
  track: HTMLElement;
  panel: HTMLElement;
  shade: Animation;
  dragged: boolean;
  /** What goes back once the list has arrived. */
  go?: () => void | Promise<void>;
  /** May a finger stop it; not while Sable still follows the system's back gesture. */
  interruptible: boolean;
  /** Links tapped in the list on the way, followed once the app has gone back. */
  taps: HTMLAnchorElement[];
  stopped: boolean;
}

let sliding: Slide | null = null;

/** Where a finger stopped a slide, for Sable's swipe to start from (`MobileNavDrawer.svelte`). */
const held = new WeakMap<HTMLElement, number>();

/**
 * Where Sable's swipe starts on this strip: where a finger has just stopped Zobel's slide, read
 * once, or undefined for Sable's own start (the list or the chat).
 */
export function heldOffset(track: HTMLElement | undefined): number | undefined {
  if (!track) return undefined;
  const offset = held.get(track);
  held.delete(track);
  return offset;
}

/**
 * Slides the strip from the chat to the list at once, in the browser's compositor; null when
 * there is nothing to slide. Either from where a drag left it, at the finger's speed, or, without
 * a drag, from the chat itself (the back arrow, or a "back" the phone reports without a gesture).
 *
 * Going back is work for the page: the chat is taken down and the list brought up to date. On a
 * slow phone that is a few hundred milliseconds, which stopped the slide halfway when it ran at
 * the same time. So `go` runs once the list has arrived, and the work happens while it already
 * stands still. Meanwhile the app has nothing else to do, so the list answers at once: a link
 * tapped on the way is followed as soon as the app has gone back, and a finger on the strip
 * stops the slide where it is and drags it on (`interruptible`). The promise tells whether the
 * slide arrived; stopped, `go` does not run.
 *
 * The strip and the list behind it get a transition to where they end up anyway, and the list's
 * shadow fades. Sable then sets the same place (lets go of its drag, or opens the list), and once
 * both are done the strip is handed back to the stylesheet.
 */
export function slideToList(
  track: HTMLElement,
  settle: Settle,
  options: {
    go?: () => void | Promise<void>;
    interruptible?: boolean;
    /** The offset on the strip is Zobel's own (a stopped slide), not a drag of Sable's. */
    ownsOffset?: boolean;
  } = {}
): Promise<boolean> | null {
  const ownsOffset = options.ownsOffset === true;
  const dragged = !ownsOffset && draggedOffset(track.style.transform) !== null;
  const panel = track.querySelector<HTMLElement>(':scope > .navigation-panel');
  if (!panel || handedOver.has(track)) return null;
  // Without a drag only a chat that covers the list slides, and only while nothing else moves it.
  if (
    !dragged &&
    (track.classList.contains('open') ||
      track.classList.contains('dragging') ||
      (track.style.transform !== '' && !ownsOffset))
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
  // The list answers while it comes in; Sable makes it inert again should the chat stay.
  panel.inert = false;
  const shade = panel.animate([{ opacity: covered }, { opacity: 0 }], {
    duration: settle.durationMs,
    easing: settle.easing,
    fill: 'forwards',
    pseudoElement: '::after',
  });
  const slide: Slide = {
    track,
    panel,
    shade,
    dragged,
    go: options.go,
    interruptible: options.interruptible ?? true,
    taps: [],
    stopped: false,
  };
  sliding = slide;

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
  slideEnds.set(slide, () => {
    watch.disconnect();
    clearTimeout(timer);
  });

  return shade.finished.then(
    async () => {
      if (slide.stopped) return false;
      slid = true;
      // The strip is where the list shows. Sable keeps the list inert for as long as the strip's
      // transition lasts once it opens the list (`MobileNavDrawer.svelte`), which here would be
      // the whole slide over again: with none, the list takes taps at once. It goes with the
      // rest once Sable has the strip back (`handBack`).
      track.style.transition = 'none';
      if (letGo()) handBack();
      if (sliding === slide) sliding = null;
      if (slide.go) {
        await slide.go();
        await whenOpen(track, LONGEST_WAIT_MS);
      }
      for (const link of slide.taps) link.click();
      return true;
    },
    () => false
  );
}

/** How a slide's own watching ends when a finger stops it. */
const slideEnds = new WeakMap<Slide, () => void>();

/**
 * A finger came down on the strip while it slid to the list: it stops where it is, and Sable's
 * swipe starts from there (`heldOffset`), so the finger drags it on, to the list or back to the
 * chat. A tap that drags nothing sends it on to the list from there (`resumeAfterTap`).
 */
function stopSlide(slide: Slide): void {
  const { track, panel, shade } = slide;
  const offset = new DOMMatrix(getComputedStyle(track).transform).m41;
  const drag = drags.get(track) ?? measureDrag(track);
  slide.stopped = true;
  sliding = null;
  slideEnds.get(slide)?.();
  shade.cancel();
  panel.style.removeProperty('transition');
  panel.style.removeProperty('transform');
  panel.style.setProperty(
    '--zobel-drawer-progress',
    clamp((-offset * drag.sign) / drag.width, 0, 1).toFixed(4)
  );
  // Back to the stylesheet's transition: from where it stands to the same place it does not move,
  // and Sable's own end of the drag then slides as it always does.
  track.style.removeProperty('transition');
  // In Sable's form for a held strip, so the stylesheet treats it as one (`motion.css`).
  track.style.transform = `translate3d(${String(offset)}px, 0px, 0px)`;
  handedOver.delete(track);
  held.set(track, offset);
  stoppedSlides.set(track, slide);
}

/** Slides a finger stopped, until that finger is lifted. */
const stoppedSlides = new WeakMap<HTMLElement, Slide>();

/**
 * The finger that stopped a slide was lifted without dragging: the slide goes on to the list
 * from where it stands, and goes back as it would have. A drag instead is Sable's swipe, which
 * ends as any other (`watchDrawer`).
 */
function resumeAfterTap(track: HTMLElement): void {
  const slide = stoppedSlides.get(track);
  stoppedSlides.delete(track);
  if (!slide || track.classList.contains('dragging')) return;
  const offset = draggedOffset(track.style.transform) ?? 0;
  const { sign, width } = drags.get(track) ?? measureDrag(track);
  track.style.removeProperty('transition');
  const resumed = slideToList(track, settleAfterRelease(offset, width, 0, sign), {
    go: slide.go,
    interruptible: true,
    ownsOffset: true,
  });
  if (!resumed) track.style.removeProperty('transform');
  if (sliding) sliding.taps.push(...slide.taps);
}

/** Resolves once Sable shows the list (`.open`), or after `waitMs` at the latest. */
export function whenOpen(track: HTMLElement, waitMs: number): Promise<void> {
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
  // Where the strip is a scroll, it scrolls to the list (motion/scroll-drawer.svelte.ts).
  const scrolled = scrollDrawer();
  if (scrolled) {
    if (!scrolled.coversList) return false;
    scrolled.toList(go);
    return true;
  }
  const track = document.querySelector<HTMLElement>('.drawer-viewport > .drawer-track');
  if (!track || track.getClientRects().length === 0) return false;
  const plan = springPlan(SPRINGS.surface, Math.max(track.clientWidth / 2, 1), 0);
  return slideToList(track, plan, { go }) !== null;
}

/**
 * While the list slides in, a finger on the strip stops the slide, and a link tapped in the list
 * waits for the app to have gone back. Installed with `watchDrawer`.
 */
function catchDuringSlide(): () => void {
  const down = (event: TouchEvent): void => {
    const slide = sliding;
    if (!slide?.interruptible || event.touches.length !== 1) return;
    if (!(event.target instanceof Node) || !slide.track.contains(event.target)) return;
    stopSlide(slide);
  };
  const click = (event: MouseEvent): void => {
    const slide = sliding;
    if (!slide || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || !slide.panel.contains(link) || !event.isTrusted) return;
    event.preventDefault();
    event.stopPropagation();
    if (!slide.taps.includes(link)) slide.taps.push(link);
  };
  const stop = [
    on(document, 'touchstart', down, { capture: true, passive: true }),
    on(document, 'click', click, { capture: true }),
  ];
  return () => {
    for (const off of stop) off();
  };
}
