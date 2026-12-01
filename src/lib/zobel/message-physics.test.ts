import { expect, test } from 'vitest';

import {
  landing,
  AT_REST,
  scrollLag,
  shareBehind,
  springBack,
  withoutOverlap,
  type Lag,
} from './message-physics';

test('a message under the finger keeps up, one further away stays behind', () => {
  expect(shareBehind(0)).toBe(0);
  expect(shareBehind(300)).toBeGreaterThan(shareBehind(100));
  expect(shareBehind(-300)).toBe(shareBehind(300));
  // Far beyond the screen it is no more than just under half of the scroll.
  expect(shareBehind(100_000)).toBe(0.45);
});

test('scrolling down the list leaves a message below its place, scrolling up above it', () => {
  expect(scrollLag(AT_REST, 40, 600, 'medium').offset).toBeGreaterThan(0);
  expect(scrollLag(AT_REST, -40, 600, 'medium').offset).toBeLessThan(0);
});

test('the strength sets how far a message stays behind, and never past its limit', () => {
  const by = (strength: 'off' | 'light' | 'medium' | 'strong') =>
    scrollLag(AT_REST, 30, 500, strength).offset;
  expect(by('off')).toBe(0);
  expect(by('light')).toBeLessThan(by('medium'));
  expect(by('medium')).toBeLessThan(by('strong'));

  let lag: Lag = AT_REST;
  for (let frame = 0; frame < 60; frame += 1) lag = scrollLag(lag, 150, 900, 'strong');
  expect(lag.offset).toBe(30);
  lag = AT_REST;
  for (let frame = 0; frame < 60; frame += 1) lag = scrollLag(lag, -150, 900, 'light');
  expect(lag.offset).toBe(-10);
});

test('the spring pulls a message back to its place and lets it rest there', () => {
  let lag: Lag = { offset: 18, speed: 0 };
  const seen: number[] = [];
  for (let frame = 0; frame < 90; frame += 1) {
    lag = springBack(lag, 1 / 60);
    seen.push(lag.offset);
  }
  // On its way back after a sixth of a second, a little past its place once, at rest in the end.
  expect(seen[9]).toBeLessThan(9);
  expect(Math.min(...seen)).toBeLessThan(0);
  expect(Math.min(...seen)).toBeGreaterThan(-3);
  expect(Math.abs(lag.offset)).toBeLessThan(0.05);
  expect(Math.abs(lag.speed)).toBeLessThan(1);
});

test('a long frame moves the spring as far as the short ones it stands for', () => {
  let short: Lag = { offset: 18, speed: 0 };
  for (let frame = 0; frame < 6; frame += 1) short = springBack(short, 1 / 120);
  const long = springBack({ offset: 18, speed: 0 }, 6 / 120);
  expect(long.offset).toBeCloseTo(short.offset, 0);
});

test('messages may be pulled apart but are not pushed into each other', () => {
  // The finger is on the third of five; those below lag further and further down.
  expect(withoutOverlap([0, 0, 0, 4, 9], 2, 2)).toEqual([0, 0, 0, 4, 9]);
  // Scrolling the other way they would rise into the ones nearer the finger: held 2 px short.
  expect(withoutOverlap([0, 0, 0, -6, -14], 2, 2)).toEqual([0, 0, 0, -2, -4]);
  // The same above the finger, mirrored.
  expect(withoutOverlap([14, 6, 0, 0, 0], 2, 2)).toEqual([4, 2, 0, 0, 0]);
  expect(withoutOverlap([-9, -4, 0, 0, 0], 2, 2)).toEqual([-9, -4, 0, 0, 0]);
});

test('a message that lags when the chat stops lands on its place at once, and past it by its strength', () => {
  const land = (strength: 'light' | 'medium' | 'strong'): number[] => {
    // Behind the scroll by the medium limit when the chat stopped at its end: below its place.
    let lag: Lag = { offset: 18, speed: landing(18, strength) };
    const offsets: number[] = [];
    for (let frame = 0; frame < 90; frame += 1) {
      lag = springBack(lag, 1 / 120);
      offsets.push(lag.offset);
    }
    expect(Math.abs(lag.offset)).toBeLessThan(0.5);
    return offsets;
  };
  const light = land('light');
  const medium = land('medium');
  const strong = land('strong');
  // It moves on in the first frame already, instead of standing still and creeping back.
  expect(18 - (light[0] ?? 18)).toBeGreaterThan(2);
  // Past its place by a couple of pixels when light, about ten at medium, more when strong.
  expect(Math.min(...light)).toBeGreaterThan(-4);
  expect(Math.min(...medium)).toBeLessThan(-8);
  expect(Math.min(...medium)).toBeGreaterThan(-14);
  expect(Math.min(...strong)).toBeLessThan(Math.min(...medium));
  expect(Math.abs(landing(18, 'off'))).toBe(0);
});
