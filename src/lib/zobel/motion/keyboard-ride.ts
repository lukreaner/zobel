import { on } from 'svelte/events';

import { motionOn } from './on.js';

/**
 * Moves what sits above the keyboard along with it (Android; the other half is
 * `ZobelKeyboardMotion.kt`, which explains why the page jumped). The app tells this module how
 * the keyboard is about to move: from which height to which, how long, and the system's own
 * curve as samples. Each group below then runs one animation on that path, which the browser
 * can do without the page's thread.
 *
 * The layout changes in one step all the same, at the start when the keyboard goes and at the
 * end when it comes. So a group is not moved by a fixed amount: it knows where it was on the
 * screen when the keyboard set off and where it has to be at the end, and whenever the layout
 * changes under it (`resize`), the animation is laid out anew from where the layout now puts it.
 */

interface Group {
  /** Everything in it that moves. */
  riders: HTMLElement[];
  /** Whose place on the screen is watched: it is anchored to the bottom, so it shows the layout's jumps. */
  reference: HTMLElement;
  /** Clips what moves out of it at the top, while it moves. */
  clip: HTMLElement | null;
  /** Where the reference's top edge was on the screen when the keyboard set off. */
  from: number;
  /** Where it ends up, or null for wherever the layout has it by then. */
  to: number | null;
  animations: Animation[];
}

interface Ride {
  groups: Group[];
  startedAt: number;
  durationMs: number;
  easing: string;
  started: boolean;
}

/** A chat and a thread: what is below the header moves, clipped where the header ends. */
const COLUMNS: readonly { column: string; reference: string }[] = [
  { column: '.chat-column', reference: ':scope > .composer-dock' },
  { column: '.thread-view', reference: ':scope > .thread-composer' },
];
/** What moves on its own, because it is itself anchored to the bottom. */
const ALONE = '.dialog-content-sheet, .dialog-content-verification, .mobile-quick-tools';
const STAYS = '.chat-background, .thread-header, .back-button, header';
/** A keyboard that never reports its end must not leave anything out of place. */
const GIVE_UP_MS = 1500;
const AFTER_END_MS = 1000;

/**
 * The room the page leaves at the bottom for the system's bar, in pixels: the gesture line, or
 * the taskbar of an unfolded phone. The edge-to-edge plugin says so in `--safe-area-inset-bottom`
 * and sets it to nothing while a keyboard is up, so whatever sits above that room moves by that
 * much less than the keyboard rises.
 */
function barRoom(): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(
    '--safe-area-inset-bottom'
  );
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) && pixels > 0 ? pixels : 0;
}

function visible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0;
}

function collect(): Group[] {
  const groups: Group[] = [];
  for (const { column, reference } of COLUMNS) {
    for (const clip of document.querySelectorAll<HTMLElement>(column)) {
      const anchor = clip.querySelector<HTMLElement>(reference);
      if (!anchor || !visible(anchor)) continue;
      const riders = [...clip.children].filter(
        (child): child is HTMLElement => child instanceof HTMLElement && !child.matches(STAYS)
      );
      groups.push({ riders, reference: anchor, clip, from: 0, to: null, animations: [] });
    }
  }
  for (const element of document.querySelectorAll<HTMLElement>(ALONE)) {
    if (!visible(element)) continue;
    groups.push({
      riders: [element],
      reference: element,
      clip: null,
      from: 0,
      to: null,
      animations: [],
    });
  }
  return groups;
}

function stop(group: Group): void {
  for (const animation of group.animations) animation.cancel();
  group.animations = [];
  group.clip?.removeAttribute('data-zobel-riding');
}

/** Lays the group's animation out from where the layout has it now. */
function lay(ride: Ride, group: Group, now: number): void {
  stop(group);
  if (!group.reference.isConnected) return;
  const elapsed = now - ride.startedAt;
  const place = group.reference.getBoundingClientRect().top;
  const start = group.from - place;
  const end = group.to === null ? 0 : group.to - place;
  if (ride.durationMs <= 0 || elapsed >= ride.durationMs) {
    if (Math.abs(end) < 0.5) return;
    // Arrived, and the layout has yet to follow: hold the place until it does.
    hold(group, end);
    return;
  }
  if (Math.abs(start) < 0.5 && Math.abs(end) < 0.5) return;
  group.clip?.setAttribute('data-zobel-riding', '');
  for (const rider of group.riders) {
    const animation = rider.animate(
      { translate: [`0 ${start.toFixed(2)}px`, `0 ${end.toFixed(2)}px`] },
      { duration: ride.durationMs, easing: ride.easing, fill: 'both', composite: 'add' }
    );
    animation.currentTime = Math.max(0, elapsed);
    group.animations.push(animation);
  }
}

function hold(group: Group, offset: number): void {
  group.clip?.setAttribute('data-zobel-riding', '');
  for (const rider of group.riders) {
    group.animations.push(
      rider.animate(
        { translate: [`0 ${offset.toFixed(2)}px`, `0 ${offset.toFixed(2)}px`] },
        { duration: 1, fill: 'both', composite: 'add' }
      )
    );
  }
}

declare global {
  interface Window {
    __zobelKeyboard?: {
      prepare: () => void;
      start: (
        from: number,
        to: number,
        durationMs: number,
        samples: number[],
        held: boolean
      ) => void;
      end: () => void;
    };
    __zobelKeyboardNative?: { setEnabled: (on: boolean) => void };
  }
}

/**
 * Starts moving with the keyboard, where the app can tell how it moves. `wanted` is asked
 * again each time, so the setting can be changed without a restart.
 */
export function rideKeyboard(wanted: () => boolean = () => true): () => void {
  const native = window.__zobelKeyboardNative;
  if (!native) return () => {};
  let ride: Ride | undefined;
  let giveUp: ReturnType<typeof setTimeout> | undefined;

  const finish = (): void => {
    clearTimeout(giveUp);
    for (const group of ride?.groups ?? []) stop(group);
    ride = undefined;
  };
  const begin = (): Ride => {
    finish();
    const groups = collect();
    for (const group of groups) group.from = group.reference.getBoundingClientRect().top;
    const next: Ride = {
      groups,
      startedAt: performance.now(),
      durationMs: 0,
      easing: 'linear',
      started: false,
    };
    giveUp = setTimeout(finish, GIVE_UP_MS);
    return next;
  };

  window.__zobelKeyboard = {
    prepare: () => {
      if (!wanted() || !motionOn()) return;
      // A keyboard that changes its mind on the way: what moves carries on from where it is.
      const moving = ride?.groups ?? [];
      const places = new Map(
        moving.map((group) => [group.reference, group.reference.getBoundingClientRect().top])
      );
      ride = begin();
      for (const group of ride.groups) group.from = places.get(group.reference) ?? group.from;
    },
    start: (from, to, durationMs, samples, held) => {
      if (!wanted() || !motionOn()) {
        finish();
        return;
      }
      ride ??= begin();
      const now = performance.now();
      ride.startedAt = now;
      ride.durationMs = durationMs;
      ride.easing = samples.length > 1 ? `linear(${samples.join(', ')})` : 'linear';
      ride.started = true;
      // From no keyboard at all, the room for the system's bar is given back to the keyboard.
      const rise = to - from - (from <= 0 ? Math.min(barRoom(), to) : 0);
      for (const group of ride.groups) {
        // Laid out for the keyboard only once it is up, the group ends above its place of now.
        for (const animation of group.animations) animation.cancel();
        group.animations = [];
        group.to = held && rise > 0 ? group.reference.getBoundingClientRect().top - rise : null;
        lay(ride, group, now);
      }
    },
    end: () => {
      if (!ride) return;
      ride.durationMs = Math.min(ride.durationMs, performance.now() - ride.startedAt);
      const waits = ride.groups.some((group) => group.to !== null);
      if (!waits) {
        finish();
        return;
      }
      // The app now gives the keyboard its room, and `resize` ends the ride. Should that not
      // come, nothing may stay moved.
      const current = ride;
      for (const group of current.groups) lay(current, group, performance.now());
      clearTimeout(giveUp);
      giveUp = setTimeout(finish, AFTER_END_MS);
    },
  };

  const relay = (): void => {
    if (!ride?.started) return;
    const now = performance.now();
    const current = ride;
    const over = now - current.startedAt >= current.durationMs;
    for (const group of current.groups) {
      // The layout has caught up with a keyboard that is up: the ride is over.
      if (over && group.to !== null) {
        stop(group);
        group.to = null;
        continue;
      }
      if (group.to !== null) group.to = null;
      lay(current, group, now);
    }
    if (over) finish();
  };
  const offs = [on(window, 'resize', relay)];

  const tell = (): void => {
    native.setEnabled(wanted() && motionOn());
  };
  tell();
  const watch = new MutationObserver(tell);
  watch.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-zobel-motion', 'data-reduced-motion', 'data-zobel-keyboard'],
  });

  return () => {
    for (const off of offs) off();
    watch.disconnect();
    finish();
    delete window.__zobelKeyboard;
    native.setEnabled(false);
  };
}
