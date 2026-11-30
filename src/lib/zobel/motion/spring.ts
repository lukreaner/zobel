/**
 * The one spring everything in Zobel moves with. A surface that a finger lets go of carries on at
 * the finger's speed, and one that is sent somewhere else on its way turns round from where it
 * is, because the curve of each move is worked out from a real spring when the move starts.
 * Nothing here touches the page: the stylesheet and the modules beside this one use the numbers.
 */

/** A spring the way Apple names its own: the time of one swing, and how much of it is damped. */
export interface Spring {
  /** Seconds one undamped swing would take. Shorter is stiffer. */
  response: number;
  /** 1 comes to rest without passing its goal, less swings past it. */
  damping: number;
}

export const SPRINGS = {
  /** Whatever covers the screen or part of it: pages, sheets, menus. Never overshoots. */
  surface: { response: 0.32, damping: 1 },
  /** Small things under a finger, which give way and come back with a little life. */
  control: { response: 0.3, damping: 0.72 },
  /** Things that pop up to be noticed: a reaction, a badge, a sent message. */
  pop: { response: 0.34, damping: 0.56 },
} as const satisfies Record<string, Spring>;

export type SpringName = keyof typeof SPRINGS;

export interface SpringState {
  /** 0 at the start, 1 at the goal. */
  value: number;
  /** In ways per second. */
  velocity: number;
}

/**
 * Where a spring stands `seconds` after it was let go at 0 with the goal at 1. `startVelocity`
 * is in ways per second, toward the goal being positive.
 */
export function springAt(spring: Spring, seconds: number, startVelocity = 0): SpringState {
  const omega = (2 * Math.PI) / spring.response;
  const damping = Math.min(Math.max(spring.damping, 0.05), 1);
  const decay = damping * omega;
  const fade = Math.exp(-decay * seconds);
  if (damping >= 1) {
    const slope = omega - startVelocity;
    const away = fade * (1 + slope * seconds);
    return { value: 1 - away, velocity: -fade * (slope - omega * (1 + slope * seconds)) };
  }
  const swing = omega * Math.sqrt(1 - damping * damping);
  const share = (decay - startVelocity) / swing;
  const cos = Math.cos(swing * seconds);
  const sin = Math.sin(swing * seconds);
  const away = fade * (cos + share * sin);
  const awaySpeed = fade * (-decay * (cos + share * sin) + swing * (share * cos - sin));
  return { value: 1 - away, velocity: -awaySpeed };
}

const STEP = 1 / 120;
const LONGEST = 2;

/** Seconds until the spring stays within `tolerance` of its goal. */
export function restTime(spring: Spring, startVelocity = 0, tolerance = 0.001): number {
  let last = 0;
  for (let seconds = STEP; seconds <= LONGEST; seconds += STEP) {
    if (Math.abs(1 - springAt(spring, seconds, startVelocity).value) > tolerance) last = seconds;
  }
  return Math.min(last + STEP, LONGEST);
}

/** How one move runs: for `transition` and `animation`, or for `Element.animate()`. */
export interface Plan {
  durationMs: number;
  easing: string;
  /** When what moves is within two pixels of its goal, and may be taken for arrived. */
  arrivedMs: number;
}

function trimmed(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

/** The spring as a timing function and the duration that belongs to it. */
export function springCurve(spring: Spring, startVelocity = 0, tolerance = 0.001): Plan {
  const seconds = restTime(spring, startVelocity, tolerance);
  const count = Math.min(48, Math.max(10, Math.round(seconds * 72)));
  const points: string[] = [];
  for (let index = 0; index <= count; index += 1) {
    const value =
      index === count ? 1 : springAt(spring, (seconds * index) / count, startVelocity).value;
    points.push(trimmed(value));
  }
  return {
    durationMs: Math.round(seconds * 1000),
    easing: `linear(${points.join(', ')})`,
    arrivedMs: Math.round(seconds * 1000),
  };
}

const NO_MOVE: Plan = { durationMs: 0, easing: 'linear', arrivedMs: 0 };
/** In ways per second: no flick is taken for faster than this. */
const FASTEST = 60;

/**
 * The spring for a move that starts at `startVelocity`, in ways per second. A spring that never
 * passes its goal would do so when it is let go faster than it can brake. For such a flick it
 * is made as much stiffer as it takes: the move still starts at the finger's speed, and is over
 * sooner.
 */
function fitted(spring: Spring, startVelocity: number): Spring {
  if (spring.damping < 1) return spring;
  const omega = (2 * Math.PI) / spring.response;
  return startVelocity > omega ? { ...spring, response: (2 * Math.PI) / startVelocity } : spring;
}

function waysPerSecond(distance: number, velocity: number): number {
  return Math.min(Math.max((velocity * 1000) / Math.abs(distance), -FASTEST), FASTEST);
}

/**
 * The move over `distance` pixels that starts at `velocity`, in pixels per millisecond with the
 * direction of the move being positive. A finger that was going the other way is turned round.
 */
export function springPlan(spring: Spring, distance: number, velocity = 0): Plan {
  const way = Math.abs(distance);
  if (way < 0.5) return NO_MOVE;
  const startVelocity = waysPerSecond(way, velocity);
  const used = fitted(spring, startVelocity);
  const plan = springCurve(used, startVelocity, Math.min(0.5 / way, 0.01));
  const arrived = restTime(used, startVelocity, Math.min(2 / way, 0.05));
  return { ...plan, arrivedMs: Math.round(arrived * 1000) };
}

/**
 * A move that is under way, kept so that the next one can start at its speed: `velocityAt()`
 * gives pixels per millisecond in the direction this move was going.
 */
export interface Flight {
  spring: Spring;
  distance: number;
  velocity: number;
  startedAt: number;
}

export function velocityAt(flight: Flight | undefined, now: number): number {
  if (!flight) return 0;
  const way = Math.abs(flight.distance);
  const seconds = (now - flight.startedAt) / 1000;
  if (way < 0.5 || seconds < 0 || seconds > LONGEST) return 0;
  const startVelocity = waysPerSecond(way, flight.velocity);
  return (
    (springAt(fitted(flight.spring, startVelocity), seconds, startVelocity).velocity * way) / 1000
  );
}

/**
 * How far something follows a finger that pulls it past its end: less and less, and never
 * further than `range`. The curve of iOS's scroll views.
 */
export function rubberBand(pulled: number, range: number, give = 0.55): number {
  if (pulled <= 0 || range <= 0) return 0;
  return (1 - 1 / ((pulled * give) / range + 1)) * range;
}

/** The custom properties `motion.css` reads its curves and durations from. */
export function springProperties(): Record<string, string> {
  const properties: Record<string, string> = {};
  for (const [name, spring] of Object.entries(SPRINGS)) {
    const curve = springCurve(spring);
    properties[`--zobel-spring-${name}`] = curve.easing;
    properties[`--zobel-spring-${name}-ms`] = `${String(curve.durationMs)}ms`;
  }
  return properties;
}
