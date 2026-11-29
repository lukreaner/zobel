/** A finger put down this soon after the page last scrolled has caught a list in motion. */
const JUST_SCROLLED_MS = 120;

let scrolledAt = -Infinity;
let caught = false;

/** Something on the page has scrolled, at `now` on the clock of `performance.now()`. */
export function noteScroll(now: number): void {
  scrolledAt = now;
}

/** A finger went down at `now`. */
export function notePress(now: number): void {
  caught = now - scrolledAt < JUST_SCROLLED_MS;
}

/**
 * Whether the finger that is down now was put down to stop a list that was still gliding. Held
 * there, it would count as a long press on whatever happened to be under it and open that
 * message's or chat's menu. Phones' own lists ignore such a press; Sable's `LongPress` asks here.
 */
export function pressCaughtAScroll(): boolean {
  return caught;
}

if (typeof document !== 'undefined') {
  // In the capture phase, so the press is judged before anything that listens for it.
  document.addEventListener(
    'scroll',
    () => {
      noteScroll(performance.now());
    },
    { capture: true, passive: true }
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.isPrimary) notePress(performance.now());
    },
    { capture: true, passive: true }
  );
}
