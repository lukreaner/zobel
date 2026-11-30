import { describe, expect, it } from 'vitest';

import {
  restTime,
  rubberBand,
  springAt,
  springCurve,
  springPlan,
  springProperties,
  SPRINGS,
  velocityAt,
} from './spring.js';

function samples(easing: string): number[] {
  return easing
    .slice('linear('.length, -1)
    .split(',')
    .map((part) => Number(part));
}

describe('springAt', () => {
  it('starts at rest where it was let go and ends at its goal', () => {
    for (const spring of Object.values(SPRINGS)) {
      expect(springAt(spring, 0).value).toBeCloseTo(0, 6);
      expect(springAt(spring, 0).velocity).toBeCloseTo(0, 6);
      expect(springAt(spring, 2).value).toBeCloseTo(1, 4);
    }
  });

  it('starts at the speed it is given', () => {
    for (const spring of Object.values(SPRINGS)) {
      expect(springAt(spring, 0, 7).velocity).toBeCloseTo(7, 6);
      expect(springAt(spring, 0, -3).velocity).toBeCloseTo(-3, 6);
    }
  });

  it('has the velocity its own values show', () => {
    const step = 1e-5;
    for (const spring of Object.values(SPRINGS)) {
      for (const seconds of [0.02, 0.1, 0.3]) {
        const slope =
          (springAt(spring, seconds + step, 4).value - springAt(spring, seconds - step, 4).value) /
          (2 * step);
        expect(springAt(spring, seconds, 4).velocity).toBeCloseTo(slope, 3);
      }
    }
  });

  it('never passes its goal as a surface, and does as a control', () => {
    let surface = 0;
    let control = 0;
    for (let seconds = 0; seconds < 1; seconds += 0.004) {
      surface = Math.max(surface, springAt(SPRINGS.surface, seconds).value);
      control = Math.max(control, springAt(SPRINGS.control, seconds).value);
    }
    expect(surface).toBeLessThanOrEqual(1);
    expect(control).toBeGreaterThan(1.02);
    expect(control).toBeLessThan(1.08);
  });
});

describe('springCurve', () => {
  it('is a timing function from 0 to 1 over the time the spring needs', () => {
    const curve = springCurve(SPRINGS.surface);
    const values = samples(curve.easing);
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(1);
    expect(curve.durationMs).toBe(Math.round(restTime(SPRINGS.surface) * 1000));
    expect(curve.durationMs).toBeGreaterThan(350);
    expect(curve.durationMs).toBeLessThan(560);
    // Most of the way is done early: that is what makes it feel quick and still land softly.
    expect(values[Math.round(values.length * 0.4)]).toBeGreaterThan(0.85);
  });
});

describe('springPlan', () => {
  it('does not move what is already there', () => {
    expect(springPlan(SPRINGS.surface, 0.2, 3).durationMs).toBe(0);
  });

  it('carries on at the speed of the finger', () => {
    const still = samples(springPlan(SPRINGS.surface, 300, 0).easing);
    const flicked = samples(springPlan(SPRINGS.surface, 300, 2).easing);
    expect(flicked[2]).toBeGreaterThan(still[2] * 2);
  });

  it('turns round a finger that was going the other way', () => {
    const values = samples(springPlan(SPRINGS.surface, 300, -1).easing);
    expect(Math.min(...values)).toBeLessThan(0);
    expect(values.at(-1)).toBe(1);
  });

  it('takes what is nearly there for arrived before the spring is at rest', () => {
    const plan = springPlan(SPRINGS.surface, 400);
    expect(plan.arrivedMs).toBeLessThan(plan.durationMs);
    expect(plan.arrivedMs).toBeGreaterThan(200);
  });

  it('lets a surface flicked hard arrive sooner instead of passing its goal', () => {
    const calm = springPlan(SPRINGS.surface, 200, 0.5);
    const hard = springPlan(SPRINGS.surface, 200, 6);
    expect(Math.max(...samples(hard.easing))).toBeLessThanOrEqual(1);
    expect(hard.durationMs).toBeLessThan(calm.durationMs);
    // Still at the finger's speed: 6 px/ms over 200 px is 30 ways a second.
    const values = samples(hard.easing);
    const step = hard.durationMs / 1000 / (values.length - 1);
    expect(values[1] / step).toBeGreaterThan(20);
  });

  it('holds a flick over a short way in check', () => {
    const values = samples(springPlan(SPRINGS.control, 4, 5).easing);
    expect(Math.max(...values)).toBeLessThan(4);
  });
});

describe('velocityAt', () => {
  it('is the speed of a move that is under way, and nothing once it is over', () => {
    const flight = { spring: SPRINGS.surface, distance: 400, velocity: 0, startedAt: 1000 };
    expect(velocityAt(flight, 1000)).toBeCloseTo(0, 6);
    expect(velocityAt(flight, 1080)).toBeGreaterThan(1);
    expect(velocityAt(flight, 1900)).toBeCloseTo(0, 2);
    expect(velocityAt(undefined, 5)).toBe(0);
  });
});

describe('rubberBand', () => {
  it('follows less and less and stays within its range', () => {
    expect(rubberBand(0, 100)).toBe(0);
    expect(rubberBand(10, 100)).toBeLessThan(10);
    expect(rubberBand(10, 100)).toBeGreaterThan(4);
    expect(rubberBand(10000, 100)).toBeLessThan(100);
    expect(rubberBand(200, 100)).toBeGreaterThan(rubberBand(100, 100));
  });
});

describe('springProperties', () => {
  it('names a curve and a duration for each spring', () => {
    const properties = springProperties();
    expect(properties['--zobel-spring-surface']).toMatch(/^linear\(0, /);
    expect(properties['--zobel-spring-pop-ms']).toMatch(/^\d+ms$/);
    expect(Object.keys(properties)).toHaveLength(Object.keys(SPRINGS).length * 2);
  });
});
