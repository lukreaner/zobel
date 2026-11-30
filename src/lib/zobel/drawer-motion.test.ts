import { expect, test } from 'vitest';

import { draggedOffset, settleAfterRelease } from './drawer-motion';

const WIDTH = 400;

function samples(easing: string): number[] {
  return easing
    .slice('linear('.length, -1)
    .split(',')
    .map((part) => Number(part));
}

/** The speed over the first stretch of the slide, in pixels per millisecond. */
function firstSpeed(position: number, velocity: number, target: 'list' | 'chat'): number {
  const { durationMs, easing } = settleAfterRelease(position, WIDTH, velocity, 1);
  const values = samples(easing);
  const remaining = target === 'list' ? -position : WIDTH + position;
  return (values[1] * remaining) / (durationMs / (values.length - 1));
}

test('a flick carries on at about the speed of the finger', () => {
  // Dragged a quarter of the way toward the list at 1.2 px/ms. The spring pulls as well, so the
  // strip is a little faster over the first stretch than the finger was, never slower.
  expect(firstSpeed(-300, 1.2, 'list')).toBeGreaterThan(1.2);
  expect(firstSpeed(-300, 1.2, 'list')).toBeLessThan(2);
  // The same toward the chat.
  expect(firstSpeed(-100, -1.2, 'chat')).toBeCloseTo(firstSpeed(-300, 1.2, 'list'), 6);
  // Let go at rest, it starts from rest.
  expect(firstSpeed(-300, 0, 'list')).toBeLessThan(firstSpeed(-300, 1.2, 'list') / 2);
});

test('a faster flick is further along early on', () => {
  expect(firstSpeed(-300, 3, 'list')).toBeGreaterThan(firstSpeed(-300, 0.6, 'list') * 2);
});

test('a slow release starts gently from where the finger left it', () => {
  const { durationMs, easing } = settleAfterRelease(-150, WIDTH, 0, 1);
  expect(samples(easing)[1]).toBeLessThan(0.06);
  expect(samples(easing).at(-1)).toBe(1);
  expect(durationMs).toBeGreaterThan(300);
  expect(durationMs).toBeLessThan(600);
});

test('a slide never passes its end', () => {
  for (const velocity of [0, 0.5, 1.2])
    expect(Math.max(...samples(settleAfterRelease(-300, WIDTH, velocity, 1).easing))).toBe(1);
});

test('right-to-left layouts mirror the directions', () => {
  // The list is toward the left there, so a flick to the left opens it.
  expect(settleAfterRelease(300, WIDTH, -1.2, -1)).toEqual(settleAfterRelease(-300, WIDTH, 1.2, 1));
});

test('reads the offset Sable writes while a finger holds the strip', () => {
  expect(draggedOffset('translate3d(-123.5px, 0, 0)')).toBe(-123.5);
  expect(draggedOffset('translate3d(40px, 0, 0)')).toBe(40);
  expect(draggedOffset('')).toBeNull();
  expect(draggedOffset('translateX(-50%)')).toBeNull();
});
