import { springAt, springCurve, SPRINGS, type Spring } from './spring.js';

/**
 * One spring that moves several things at once, in the browser's compositor, and that can be
 * sent somewhere else at any moment: it turns round from where it is, at the speed it has, as a
 * thing in the hand does. What it moves is described by tracks, each a keyframe for a place of
 * the spring between 0 and 1 (`MorphTrack.frame`); each move is one `Element.animate()` per
 * track, whose timing function is the spring itself.
 *
 * Not in use at the moment: kept from a test of a chat growing out of its row in the list, which
 * was taken out again (Zobel 0.37.0), for when something moves this way again.
 */

export interface MorphTrack {
  element: Element;
  /** The keyframe for the spring at `place`: 0 where it starts out, 1 where it is at home. */
  frame: (place: number) => Keyframe;
  pseudoElement?: string;
}

interface Flight {
  from: number;
  to: number;
  /** In ways per second, toward `to`. */
  startVelocity: number;
  startedAt: number;
  spring: Spring;
}

/** Where a move from `from` to `to` is, `seconds` after it started, and how fast (per second). */
export function placeAt(
  flight: Pick<Flight, 'from' | 'to' | 'startVelocity' | 'spring'>,
  seconds: number
): { place: number; velocity: number } {
  const way = flight.to - flight.from;
  if (Math.abs(way) < 1e-6) return { place: flight.to, velocity: 0 };
  const state = springAt(flight.spring, Math.max(seconds, 0), flight.startVelocity);
  return { place: flight.from + way * state.value, velocity: way * state.velocity };
}

/** A velocity in places per second as ways per second of a move over `way`. */
export function waysPerSecond(velocity: number, way: number): number {
  if (Math.abs(way) < 1e-6) return 0;
  return Math.min(Math.max(velocity / way, -60), 60);
}

export class Morph {
  #tracks: MorphTrack[];
  #flight: Flight | null = null;
  #animations: Animation[] = [];
  #place: number;
  readonly #spring: Spring;

  constructor(tracks: MorphTrack[], place: number, spring: Spring = SPRINGS.surface) {
    this.#tracks = tracks;
    this.#place = place;
    this.#spring = spring;
  }

  /** Where the spring is now, and how fast it goes (places per second). */
  now(): { place: number; velocity: number } {
    const flight = this.#flight;
    if (!flight) return { place: this.#place, velocity: 0 };
    // The animation may have waited for the chat to be built before its first frame.
    // Reverse from what is on screen, even if the main thread has been busy.
    const time = this.#animations.at(0)?.currentTime;
    const elapsed = typeof time === 'number' ? time : performance.now() - flight.startedAt;
    return placeAt(flight, elapsed / 1000);
  }

  /** Holds everything where it is now, as the next move's start: a finger has taken it. */
  hold(place?: number): void {
    const at = place ?? this.now().place;
    this.#cancel();
    this.#flight = null;
    this.#place = at;
    this.#show(at);
  }

  /**
   * Moves to `to` from wherever it is, at the speed it has, or at `velocity` (places per second)
   * if given, as from a finger that let go. Resolves once it is there, false if sent elsewhere.
   */
  to(to: number, velocity?: number): Promise<boolean> {
    const { place, velocity: going } = this.now();
    this.#cancel();
    const way = to - place;
    const startVelocity = waysPerSecond(velocity ?? going, way);
    const reduced = document.documentElement.dataset.reducedMotion === 'on';
    if (Math.abs(way) < 0.001 || reduced) {
      this.#flight = null;
      this.#place = to;
      this.#show(to);
      return Promise.resolve(true);
    }
    const curve = springCurve(this.#spring, startVelocity, 0.002);
    const flight: Flight = {
      from: place,
      to,
      startVelocity,
      startedAt: performance.now(),
      spring: this.#spring,
    };
    this.#flight = flight;
    const timing: KeyframeAnimationOptions = {
      duration: curve.durationMs,
      easing: curve.easing,
      fill: 'forwards',
    };
    this.#animations = this.#tracks.map((track) =>
      track.element.animate([track.frame(place), track.frame(to)], {
        ...timing,
        pseudoElement: track.pseudoElement,
      })
    );
    const first = this.#animations.at(0);
    if (!first) return Promise.resolve(true);
    return first.finished.then(
      () => {
        if (this.#flight !== flight) return false;
        this.#flight = null;
        this.#place = to;
        return true;
      },
      () => false
    );
  }

  /** Lets go of everything: the elements are drawn as the stylesheet has them again. */
  release(): void {
    this.#cancel();
    this.#flight = null;
  }

  #show(place: number): void {
    this.#animations = this.#tracks.map((track) =>
      track.element.animate([track.frame(place), track.frame(place)], {
        duration: 1,
        fill: 'forwards',
        pseudoElement: track.pseudoElement,
      })
    );
    for (const animation of this.#animations) animation.pause();
  }

  #cancel(): void {
    for (const animation of this.#animations) animation.cancel();
    this.#animations = [];
  }
}
