import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';

import { inlineSign } from '#lib/language.svelte.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

import { Morph, type MorphTrack } from './morph.js';
import { SPRINGS, springPlan } from './spring.js';

import './scroll-drawer.css';

/**
 * The swipe between the chat list and a chat on a phone, carried by the browser as a scroll
 * (Appearance → "Native animations", experimental).
 *
 * Sable moves the strip that holds list and chat by script: every move of the finger goes
 * through the page's script, which sets the strip's place, before the browser draws it. While
 * the app is busy (a sync, a chat being built), the strip stands still under the finger for as
 * long. Here list and chat are two pages of a scroll that snaps to either of them, and the
 * browser follows the finger itself, off the page's script, as it does when a chat scrolls. How
 * far the list is covered, its shade and its place behind the chat, follow the scroll in the
 * stylesheet (`scroll-drawer.css`), also without the script.
 *
 * The app learns where the swipe ended once the scroll has come to rest, and goes back to the
 * list or on to the chat as it does at the end of Sable's swipe. Going back by other ways (the
 * back arrow, the system's back) scrolls to where the app now is.
 */

export interface ScrollDrawerOptions {
  /** Whether the app shows the list (Sable's `mobileDrawer` state). */
  open: () => boolean;
  /** While the route changes the page is replaced, not slid. */
  instant: () => boolean;
  /** Pages that stay on one side, as the tabs do, cannot be swiped. */
  pinned: () => boolean;
  /** Shows the list or the chat, as the end of Sable's swipe does. */
  setOpen: (open: boolean) => void;
}

/** Whether the swipe is a scroll: the test is on, with Zobel's motion, on a phone. */
export function scrollSwipeActive(wideLayout: boolean): boolean {
  return preferences.scrollSwipe && preferences.zobelMotion && !wideLayout;
}

/** A place the scroll counts as having reached, in pixels. */
const NEAR = 2;

/** For this long after a change of size, the scroll stays where the app is. */
const AFTER_RESIZE_MS = 500;

/** Where a row of the list is, in the list. */
interface RowPlace {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * A chat opened this soon after a row was tapped grows out of that row. Generous, for a chat that
 * takes long to open on a slow phone; showing the list again forgets the tap.
 */
const TAPPED_MS = 8000;
/** How round a row's corners are, which the chat starts out with. */
const ROW_RADIUS_PX = 14;
/** How far the list falls back while a chat grows over it. */
const LIST_BACK = 0.06;

/** Without `scrollend`, the scroll is at rest once it has not moved for this long. */
const REST_MS = 160;

class ScrollDrawer {
  readonly #viewport: HTMLElement;
  readonly #options: ScrollDrawerOptions;
  #shown = false;
  #touching = false;
  /** What goes back once the list has been reached, for a "back" that started the scroll. */
  #arrive: (() => void) | null = null;
  /** The system's back gesture moves the scroll itself, and snapping would fight it. */
  #following = false;
  #restTimer: ReturnType<typeof setTimeout> | undefined;
  /** When the strip last changed its size: turning the phone, or folding it. */
  #resizedAt = -Infinity;
  /** The glide under way, as the compositor's animations of the strip, the list and its shade. */
  #glide: Animation[] | undefined;
  /** Where the row a chat was last opened from is in the list, and when it was pressed. */
  #tapped: { place: RowPlace; at: number } | null = null;
  /** A chat growing out of its row or shrinking back into it, and where it is going. */
  #morph: { motion: Morph; to: 0 | 1; row: RowPlace } | null = null;
  readonly #stop: (() => void)[] = [];

  constructor(viewport: HTMLElement, options: ScrollDrawerOptions) {
    this.#viewport = viewport;
    this.#options = options;
    const listen = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void
    ): void => {
      viewport.addEventListener(type, handler, { passive: true });
      this.#stop.push(() => {
        viewport.removeEventListener(type, handler);
      });
    };
    listen('touchstart', () => {
      if (this.#arrive) return;
      this.#touching = true;
      // The scroll is where the glide was going already; the finger carries on from there.
      this.#finishGlide();
      this.#finishMorph();
    });
    // The row a chat is opened from, which it grows out of (`#growFrom`).
    const tapped = (event: PointerEvent): void => {
      const row =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('.navigation-panel .room-row-wrap')
          : null;
      // Its place, not the element: Sable builds the row anew once its chat is the one shown.
      const place = row ? this.#placeOf(row) : null;
      if (place) this.#tapped = { place, at: performance.now() };
    };
    // Pressed rather than clicked: Sable's rows may go on a touch before a click comes.
    viewport.addEventListener('pointerdown', tapped, { capture: true, passive: true });
    this.#stop.push(() => {
      viewport.removeEventListener('pointerdown', tapped, { capture: true });
    });
    const lift = (event: TouchEvent): void => {
      if (event.touches.length === 0) this.#touching = false;
    };
    listen('touchend', lift);
    listen('touchcancel', lift);
    // Turned or folded, the page is as wide as the screen anew, and the scroll still at the old
    // width: the browser snapped it to the nearest page, the list as often as not, and that was
    // taken for a swipe back to the list. It goes where the app is, at once.
    // A ResizeObserver reports once as it starts, for a size that did not change.
    let measured = false;
    const watch = new ResizeObserver(() => {
      if (measured) this.#resized();
      measured = true;
    });
    watch.observe(viewport);
    // The window hears of it first, before the browser has snapped the scroll anew.
    const turned = (): void => {
      this.#resizedAt = performance.now();
    };
    window.addEventListener('resize', turned);
    this.#stop.push(() => {
      watch.disconnect();
      window.removeEventListener('resize', turned);
    });
    if ('onscrollend' in window) {
      listen('scrollend', () => {
        this.#atRest();
      });
    } else {
      listen('scroll', () => {
        clearTimeout(this.#restTimer);
        this.#restTimer = setTimeout(() => {
          this.#atRest();
        }, REST_MS);
      });
    }
  }

  stop(): void {
    // A detached drawer must neither navigate nor reset the next drawer's scroll.
    this.#arrive = null;
    this.#morph?.motion.release();
    this.#morph = null;
    this.#finishGlide();
    clearTimeout(this.#restTimer);
    for (const off of this.#stop) off();
    this.#viewport.style.removeProperty('scroll-snap-type');
  }

  /** Where the scroll shows the chat: a page's width toward the inline end. */
  get #chatLeft(): number {
    return inlineSign() * this.#viewport.clientWidth;
  }

  get #showsList(): boolean {
    return Math.abs(this.#viewport.scrollLeft) < NEAR;
  }

  get #showsChat(): boolean {
    return Math.abs(this.#viewport.scrollLeft - this.#chatLeft) < NEAR;
  }

  /** The app's state changed: the scroll goes there, at once the first time or for a new page. */
  show(open: boolean, instant: boolean): void {
    const first = !this.#shown;
    this.#shown = true;
    if (this.#touching || this.#following || this.#arrive) return;
    const left = open ? 0 : this.#chatLeft;
    if (Math.abs(this.#viewport.scrollLeft - left) < NEAR) return;
    // A chat opened from a row grows out of it, also when the route changes with it: the page
    // it shows is new either way.
    const row = !open && !first ? this.#tappedRow() : null;
    // And the list shown again, however that came about, takes the chat back into its row.
    // A chat still growing goes back to the row it came from.
    const home =
      open && !first && !instant && this.#showsChat
        ? (this.#morph?.row ?? this.#rowOfChat())
        : null;
    // A row tapped long ago is not the one the next chat comes from.
    if (open) this.#tapped = null;
    if (row) this.#growFrom(row);
    else if (home) this.#shrinkInto(home, () => undefined);
    else if (first || instant) this.#viewport.scrollTo({ left, behavior: 'instant' });
    else this.#glideTo(left);
  }

  /**
   * Glides to `left` on Zobel's spring: from the speed it is given (pixels a millisecond, toward
   * `left`), and `pace` times as fast as the spring itself.
   *
   * Without a script on the way: the scroll goes to `left` at once, and the strip is drawn back
   * where it was and slides there in the browser's compositor, as a finger's scroll does. The
   * list's place behind the chat and its shade, which follow the scroll in the stylesheet, slide
   * along with the same curve. The browser's own smooth scroll set off slowly and took half a
   * second; a script that set the scroll frame by frame stood still whenever the app was busy.
   */
  #glideTo(left: number, velocity = 0, pace = 1): void {
    this.#finishGlide();
    const viewport = this.#viewport;
    const from = viewport.scrollLeft;
    const distance = left - from;
    const track = viewport.querySelector<HTMLElement>(':scope > .drawer-track');
    const list = track?.querySelector<HTMLElement>(':scope > .navigation-panel');
    const still = document.documentElement.dataset.reducedMotion === 'on';
    viewport.scrollLeft = left;
    if (Math.abs(distance) < NEAR || !track || !list || still) {
      this.#atRest();
      return;
    }
    // Chrome snaps to where an element is drawn, and the strip that carries a snap point is drawn
    // moving: snapping waits until the glide is over, at a page.
    viewport.style.scrollSnapType = 'none';
    const plan = springPlan(SPRINGS.surface, Math.abs(distance), velocity);
    const timing: KeyframeAnimationOptions = {
      duration: Math.max(plan.durationMs / pace, 1),
      easing: plan.easing,
    };
    const width = Math.max(viewport.clientWidth, 1);
    const root = getComputedStyle(document.documentElement);
    const shift = Number.parseFloat(root.getPropertyValue('--zobel-behind-shift')) / 100 || 0.3;
    const dim = Number.parseFloat(root.getPropertyValue('--zobel-behind-dim')) || 0.2;
    // Where the list stands behind the chat, and how dark, at a place of the scroll.
    const behind = (place: number): string =>
      `${String(Math.abs(place) * (1 - shift) * inlineSign())}px 0px`;
    const shade = (place: number): number => (Math.abs(place) / width) * dim;
    const animations = [
      track.animate(
        [{ transform: `translateX(${String(distance)}px)` }, { transform: 'translateX(0px)' }],
        timing
      ),
      list.animate([{ translate: behind(from) }, { translate: behind(left) }], timing),
      list.animate([{ opacity: shade(from) }, { opacity: shade(left) }], {
        ...timing,
        pseudoElement: '::after',
      }),
    ];
    this.#glide = animations;
    void animations[0].finished.then(
      () => {
        if (this.#glide !== animations) return;
        this.#glide = undefined;
        this.#atRest();
      },
      () => undefined
    );
  }

  /** A finger lands on the gliding strip: it is where it was going at once. */
  #finishGlide(): void {
    const glide = this.#glide;
    if (glide === undefined) return;
    this.#glide = undefined;
    for (const animation of glide) animation.cancel();
    if (!this.#following) this.#viewport.style.removeProperty('scroll-snap-type');
  }

  #resized(): void {
    if (!this.#shown) return;
    this.#resizedAt = performance.now();
    if (this.#touching || this.#following || this.#arrive) return;
    this.#finishGlide();
    this.#finishMorph();
    this.#viewport.scrollTo({
      left: this.#options.open() ? 0 : this.#chatLeft,
      behavior: 'instant',
    });
  }

  /** The scroll came to rest: the app follows to where it is. */
  #atRest(): void {
    // Opening sets scrollLeft immediately. Its scrollend can arrive after Back has
    // started shrinking the chat, while the scroll still points at the chat.
    if (this.#touching || this.#following || this.#glide || this.#morph) return;
    // Right after a change of size, a scroll that came to rest is the browser's, not the reader's.
    if (!this.#arrive && performance.now() - this.#resizedAt < AFTER_RESIZE_MS) {
      this.#viewport.style.removeProperty('scroll-snap-type');
      const left = this.#options.open() ? 0 : this.#chatLeft;
      if (Math.abs(this.#viewport.scrollLeft - left) >= NEAR) {
        this.#viewport.scrollTo({ left, behavior: 'instant' });
      }
      return;
    }
    if (this.#showsList) {
      const arrive = this.#arrive;
      this.#arrive = null;
      this.#viewport.style.removeProperty('scroll-snap-type');
      if (arrive) arrive();
      else if (!this.#options.open()) this.#options.setOpen(true);
    } else if (this.#showsChat) {
      this.#arrive = null;
      this.#viewport.style.removeProperty('scroll-snap-type');
      if (this.#options.open()) this.#options.setOpen(false);
    }
  }

  /** Where the row just tapped is, if the chat is opening from it now. */
  #tappedRow(): RowPlace | null {
    const tapped = this.#tapped;
    if (!tapped || performance.now() - tapped.at > TAPPED_MS) return null;
    return tapped.place;
  }

  /** Where `row` is in the list, which is where it is on the page while the list is shown. */
  #placeOf(row: HTMLElement): RowPlace | null {
    const list = row.closest<HTMLElement>('.navigation-panel');
    if (!list) return null;
    const box = row.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    // Down from the top of the page the chat is in; across from the list's edge, which moves
    // with the strip.
    const pageTop = this.#viewport.getBoundingClientRect().top;
    return {
      top: box.top - pageTop,
      left: box.left - listBox.left,
      width: box.width,
      height: box.height,
    };
  }

  /** Where the row of the chat shown is in the list, if it is in view there. */
  #rowOfChat(): RowPlace | null {
    const list = this.#viewport.querySelector<HTMLElement>(
      ':scope > .drawer-track > .navigation-panel'
    );
    const current = list?.querySelector<HTMLElement>('.room-row-wrap [aria-current="page"]');
    const row = current?.closest<HTMLElement>('.room-row-wrap');
    if (!list || !row || !list.contains(row)) return null;
    const box = row.getBoundingClientRect();
    const scroller = row.closest<HTMLElement>('.room-nav-content') ?? list;
    const view = scroller.getBoundingClientRect();
    return box.height > 0 && box.bottom > view.top && box.top < view.bottom
      ? this.#placeOf(row)
      : null;
  }

  /**
   * What a chat that grows out of `row` is drawn as, for a place between 0, the row, and 1, the
   * whole page: the chat cut to the row's box, widening to its own; the list under it, where it
   * is when it is shown, falling back a little and dimming as the chat grows over it.
   */
  #morphTracks(row: RowPlace): MorphTrack[] | null {
    const viewport = this.#viewport;
    const track = viewport.querySelector<HTMLElement>(':scope > .drawer-track');
    const list = track?.querySelector<HTMLElement>(':scope > .navigation-panel');
    const chat = track?.querySelector<HTMLElement>(':scope > .content-panel');
    if (!list || !chat) return null;
    const page = viewport.getBoundingClientRect();
    // Where the row is when the list is shown: as far into the page as into the list.
    const { top, left } = row;
    const rowBox = row;
    // The chat starts as its own top, its header, lying where the row is, as wide as the row:
    // it is moved down to the row and cut to the row's height, and unfolds from there.
    const inset = {
      left: Math.max(left, 0),
      right: Math.max(page.width - left - rowBox.width, 0),
      bottom: Math.max(page.height - rowBox.height, 0),
    };
    const root = getComputedStyle(document.documentElement);
    const dim = Number.parseFloat(root.getPropertyValue('--zobel-behind-dim')) || 0.2;
    const origin = `${String(left + rowBox.width / 2)}px ${String(top + rowBox.height / 2)}px`;
    const along = (from: number, place: number): string => `${String(from * (1 - place))}px`;
    return [
      {
        element: chat,
        frame: (place) => ({
          translate: `0px ${along(Math.max(top, 0), place)}`,
          clipPath: `inset(0px ${along(inset.right, place)} ${along(
            inset.bottom,
            place
          )} ${along(inset.left, place)} round ${along(ROW_RADIUS_PX, place)})`,
        }),
      },
      {
        element: list,
        frame: (place) => ({
          translate: `${String(inlineSign() * page.width)}px 0px`,
          scale: String(1 - LIST_BACK * place),
          transformOrigin: origin,
        }),
      },
      {
        element: list,
        pseudoElement: '::after',
        frame: (place) => ({ opacity: dim * place }),
      },
    ];
  }

  /** The chat just opened from `row` grows out of it, the list falling back behind it. */
  #growFrom(row: RowPlace): void {
    this.#finishGlide();
    const tracks = this.#morphTracks(row);
    if (!tracks || document.documentElement.dataset.reducedMotion === 'on') {
      this.#glideTo(this.#chatLeft);
      return;
    }
    this.#tapped = null;
    const viewport = this.#viewport;
    viewport.style.scrollSnapType = 'none';
    viewport.scrollLeft = this.#chatLeft;
    const motion = new Morph(tracks, 0);
    this.#morph = { motion, to: 1, row };
    void motion.to(1).then(() => {
      if (this.#morph?.motion !== motion || this.#morph.to !== 1) return;
      this.#morph = null;
      motion.release();
      viewport.style.removeProperty('scroll-snap-type');
    });
  }

  /**
   * The chat shrinks back into `row`, from wherever it is, a chat still growing included, and
   * `go` goes back once it is there.
   */
  #shrinkInto(row: RowPlace, go: () => void): void {
    this.#finishGlide();
    const viewport = this.#viewport;
    let motion = this.#morph?.motion;
    if (!motion) {
      const tracks = this.#morphTracks(row);
      if (!tracks || document.documentElement.dataset.reducedMotion === 'on') {
        this.#arrive = go;
        this.#glideTo(0);
        return;
      }
      motion = new Morph(tracks, 1);
    }
    const shrinking = motion;
    viewport.style.scrollSnapType = 'none';
    const closing = { motion: shrinking, to: 0, row } as const;
    this.#morph = closing;
    this.#arrive = go;
    // Landed, or stopped by anything but another move of its own: it is in the list either way,
    // so that nothing is left half-way.
    void shrinking.to(0).then(() => {
      if (this.#morph !== closing) return;
      this.#landInList(shrinking);
    });
  }

  /** The chat is back in its row: the list is shown as itself, and the app goes back. */
  #landInList(motion: Morph): void {
    const viewport = this.#viewport;
    this.#morph = null;
    viewport.scrollLeft = 0;
    motion.release();
    viewport.style.removeProperty('scroll-snap-type');
    const arrive = this.#arrive;
    this.#arrive = null;
    if (arrive) arrive();
    else if (!this.#options.open()) this.#options.setOpen(true);
  }

  /** A finger lands while a chat grows or shrinks: it is where it was going at once. */
  #finishMorph(): void {
    const morph = this.#morph;
    if (!morph) return;
    if (morph.to === 0) {
      this.#landInList(morph.motion);
      return;
    }
    this.#morph = null;
    morph.motion.release();
    this.#viewport.style.removeProperty('scroll-snap-type');
  }

  /** Whether the chat covers the list now, so that going back slides. */
  get coversList(): boolean {
    return !this.#arrive && !this.#options.open() && !this.#options.pinned() && !this.#showsList;
  }

  /**
   * Glides to the list, and `go` goes back once it is there. The back gesture hands on how fast
   * it was going, and asks for a quicker pace: the system has taken it for "back" already.
   */
  toList(go: () => void, velocity = 0, pace = 1): void {
    // A chat opened from a row that is still there shrinks back into it, unless a finger has
    // moved it aside already, which the glide carries on from.
    const row = this.#morph?.row ?? this.#rowOfChat();
    if (row && !this.#following && this.#showsChat) {
      this.#shrinkInto(row, go);
      return;
    }
    if (this.#morph) {
      this.#finishMorph();
    }
    this.#arrive = go;
    this.#following = false;
    this.#glideTo(0, velocity, pace);
  }

  /** The system's back gesture starts: the scroll follows it instead of the finger. */
  beginFollow(): void {
    this.#touching = false;
    this.#finishGlide();
    this.#finishMorph();
    this.#following = true;
    // Snapping would pull each place set here back to a page.
    this.#viewport.style.scrollSnapType = 'none';
  }

  /** Where the gesture is: this far from the chat toward the list, in pixels. */
  follow(distance: number): void {
    const width = this.#viewport.clientWidth;
    const moved = Math.min(Math.max(distance, 0), width);
    this.#viewport.scrollLeft = inlineSign() * (width - moved);
  }

  /** The gesture was taken back: the chat stays. */
  cancelFollow(): void {
    this.#following = false;
    this.#glideTo(this.#chatLeft);
  }
}

let current: ScrollDrawer | null = null;

/** The scroll on the phone's strip while it is one, for the back gesture and the back arrow. */
export function scrollDrawer(): ScrollDrawer | null {
  return current;
}

/** Makes Sable's strip of list and chat a scroll that snaps (`MobileNavDrawer.svelte`). */
export function scrollSwipe(options: ScrollDrawerOptions): Attachment<HTMLElement> {
  return (viewport) => {
    const root = document.documentElement;
    root.dataset.zobelScrollSwipe = 'on';
    const drawer = new ScrollDrawer(viewport, options);
    current = drawer;
    $effect(() => {
      const open = options.open();
      drawer.show(
        open,
        untrack(() => options.instant())
      );
    });
    $effect(() => {
      viewport.toggleAttribute('data-zobel-pinned', options.pinned());
    });
    return () => {
      drawer.stop();
      if (current === drawer) current = null;
      delete root.dataset.zobelScrollSwipe;
      viewport.removeAttribute('data-zobel-pinned');
    };
  };
}
