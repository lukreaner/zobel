import type { Attachment } from 'svelte/attachments';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { shouldReduceMotion } from '#lib/ui/motion.js';

import { messagePhysics } from './message-physics.js';

const MOVE_MS = 260;
const EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
const ROW = ':scope > .window-row';

function keyOf(row: Element): string | undefined {
  return row.querySelector<HTMLElement>(':scope > [data-row-key]')?.dataset.rowKey;
}

/**
 * How far each row moved when the same rows changed from `before` to `after`, given their
 * heights. Null when rows came or went, which is the list scrolling or changing, not reordering.
 */
export function rowShifts(
  before: readonly string[],
  after: readonly string[],
  heights: ReadonlyMap<string, number>
): Map<string, number> | null {
  if (before.length !== after.length || before.some((key) => !heights.has(key))) return null;
  if (after.some((key) => !before.includes(key))) return null;
  const tops = (order: readonly string[]): Map<string, number> => {
    const result = new Map<string, number>();
    let top = 0;
    for (const key of order) {
      result.set(key, top);
      top += heights.get(key) ?? 0;
    }
    return result;
  };
  const old = tops(before);
  const now = tops(after);
  const shifts = new Map<string, number>();
  for (const key of after) {
    const shift = (old.get(key) ?? 0) - (now.get(key) ?? 0);
    if (shift !== 0) shifts.set(key, shift);
  }
  return shifts;
}

/**
 * Chats that change places in the list, as when a new message lifts one to the top, glide to
 * their new place. Sable swaps them in one step. For the list of rooms in `RoomNav.svelte`.
 */
export const reorderSmoothly: Attachment<HTMLElement> = (list) => {
  if (!preferences.zobelMotion) return;
  const order = (): string[] => [...list.querySelectorAll(ROW)].flatMap((row) => keyOf(row) ?? []);
  let before = order();

  const observer = new MutationObserver(() => {
    const rows = [...list.querySelectorAll<HTMLElement>(ROW)];
    const after = rows.flatMap((row) => keyOf(row) ?? []);
    const previous = before;
    before = after;
    if (shouldReduceMotion() || after.join('\n') === previous.join('\n')) return;
    const heights = new Map<string, number>();
    for (const row of rows) {
      const key = keyOf(row);
      if (key !== undefined) heights.set(key, row.offsetHeight);
    }
    const shifts = rowShifts(previous, after, heights);
    if (!shifts) return;
    for (const row of rows) {
      const shift = shifts.get(keyOf(row) ?? '');
      if (shift === undefined) continue;
      row.animate([{ transform: `translateY(${String(shift)}px)` }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: EASING,
      });
    }
  });
  observer.observe(list, { childList: true });
  return () => {
    observer.disconnect();
  };
};

const ARRIVE_MS = 180;
const RISE_MS = 420;
/** The soft spring of `motion.css`, which a script cannot read from there in time. */
const SPRING =
  'linear(0, 0.037, 0.1258, 0.2404, 0.363, 0.4823, 0.5912, 0.6864, 0.7666, 0.8319, 0.8838, 0.9237, 0.9535, 0.9751, 0.9901, 1, 1.0061, 1.0095, 1.0109, 1.011, 1.0104, 1.0092, 1.0079, 1.0065, 1.0053, 1.0041, 1.0031, 1.0023, 1)';
const FADE_IN: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];

/**
 * A chat's messages fade in when they replace an empty page or another chat's, and a message that
 * arrives or is sent while the chat is at its newest end fades in and rises into place. Sable
 * puts them there in one step. For the scrolling element of `TimelineList.svelte`. The timeline
 * measures its rows and the first element in each, so only opacity is animated on those, and the
 * rise on the bubble inside.
 */
const fadeInArrivals: Attachment<HTMLElement> = (viewport) => {
  if (!preferences.zobelMotion) return;
  const rows = viewport.querySelector('.window-rows');
  if (!rows) return;
  let first = rows.firstElementChild;
  let last = rows.lastElementChild;

  const observer = new MutationObserver((records) => {
    const before = { first, last };
    first = rows.firstElementChild;
    last = rows.lastElementChild;
    if (shouldReduceMotion() || !(last instanceof HTMLElement) || last === before.last) return;

    // Nothing of what was there is left: these are a chat's first messages, another chat's, or a
    // far jump within this one. Scrolling always keeps one end of what was there.
    const replaced = !before.first?.isConnected && !before.last?.isConnected;
    if (replaced) {
      rows.animate(FADE_IN, { duration: ARRIVE_MS, easing: 'ease-out' });
      return;
    }

    const newest = last;
    const arrived =
      before.last?.isConnected === true &&
      records.some((record) => [...record.addedNodes].includes(newest));
    if (!arrived) return;
    // The new row has made the chat taller by its own height and the timeline has yet to follow.
    const fromEnd = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
    if (fromEnd > newest.offsetHeight + 8) return;
    newest.animate(FADE_IN, { duration: ARRIVE_MS, easing: 'ease-out' });
    const bubble = newest.querySelector<HTMLElement>('.message > .message-content');
    if (!bubble) return;
    const own = bubble.parentElement?.classList.contains('align-own') ?? false;
    const end = getComputedStyle(bubble).direction === 'rtl' ? 'left' : 'right';
    const origin = `bottom ${own ? end : end === 'right' ? 'left' : 'right'}`;
    bubble.animate(
      [
        { transform: 'translateY(0.75rem) scale(0.94)', transformOrigin: origin },
        { transform: 'none', transformOrigin: origin },
      ],
      { duration: RISE_MS, easing: SPRING }
    );
  });
  observer.observe(rows, { childList: true });
  return () => {
    observer.disconnect();
  };
};

/** Everything Zobel adds to how the messages of a chat move, for `TimelineList.svelte`. */
export const timelineMotion: Attachment<HTMLElement> = (viewport) => {
  const stop = [fadeInArrivals(viewport), messagePhysics(viewport)];
  return () => {
    for (const off of stop) off?.();
  };
};
