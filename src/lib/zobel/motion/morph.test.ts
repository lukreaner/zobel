import { describe, expect, it } from 'vitest';

import { placeAt, waysPerSecond } from './morph.js';
import { SPRINGS } from './spring.js';

describe('placeAt', () => {
  const flight = { from: 0, to: 1, startVelocity: 0, spring: SPRINGS.surface };

  it('starts where the move starts and arrives where it goes', () => {
    expect(placeAt(flight, 0).place).toBeCloseTo(0, 5);
    expect(placeAt(flight, 2).place).toBeCloseTo(1, 3);
  });

  it('goes the other way too, and its speed points that way', () => {
    const back = { ...flight, from: 1, to: 0 };
    const midway = placeAt(back, 0.08);
    expect(midway.place).toBeLessThan(1);
    expect(midway.place).toBeGreaterThan(0);
    expect(midway.velocity).toBeLessThan(0);
  });

  it('keeps the speed it was given at the start', () => {
    // A move over half the way, started at 3 places per second: 6 ways per second.
    const sent = { ...flight, to: 0.5, startVelocity: waysPerSecond(3, 0.5) };
    expect(placeAt(sent, 0).velocity).toBeCloseTo(3, 5);
  });

  it('turned round mid-way, the next move starts at the speed the last one had', () => {
    const opening = placeAt(flight, 0.1);
    const closing = { from: opening.place, to: 0, spring: SPRINGS.surface };
    const startVelocity = waysPerSecond(opening.velocity, closing.to - closing.from);
    expect(placeAt({ ...closing, startVelocity }, 0).velocity).toBeCloseTo(opening.velocity, 5);
  });
});

describe('waysPerSecond', () => {
  it('is nothing for no way, and held to a sane range', () => {
    expect(waysPerSecond(5, 0)).toBe(0);
    expect(waysPerSecond(1000, 0.01)).toBe(60);
  });
});
