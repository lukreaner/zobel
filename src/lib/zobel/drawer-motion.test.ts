import { expect, test } from 'vitest';

import { draggedOffset, settleAfterRelease } from './drawer-motion';

const WIDTH = 400;

function firstSpeed(position: number, velocity: number, target: 'list' | 'chat'): number {
  const { durationMs, easing } = settleAfterRelease(position, WIDTH, velocity, 1);
  const [x1, y1] = /cubic-bezier\(([\d.]+), ([\d.]+)/.exec(easing)?.slice(1).map(Number) ?? [1, 0];
  const remaining = target === 'list' ? -position : WIDTH + position;
  return (y1 / x1) * (remaining / durationMs);
}

test('a flick carries on at about the speed of the finger', () => {
  // Dragged a quarter of the way toward the list at 1.2 px/ms.
  expect(firstSpeed(-300, 1.2, 'list')).toBeCloseTo(1.2, 1);
  // The same toward the chat.
  expect(firstSpeed(-100, -1.2, 'chat')).toBeCloseTo(1.2, 1);
});

test('a faster flick finishes sooner', () => {
  const slow = settleAfterRelease(-300, WIDTH, 0.6, 1).durationMs;
  const fast = settleAfterRelease(-300, WIDTH, 3, 1).durationMs;
  expect(fast).toBeLessThan(slow);
  expect(fast).toBeGreaterThanOrEqual(180);
  expect(slow).toBeLessThanOrEqual(420);
});

test('a slow release starts gently from where the finger left it', () => {
  const { durationMs, easing } = settleAfterRelease(-150, WIDTH, 0, 1);
  expect(durationMs).toBe(420);
  expect(easing).toBe('cubic-bezier(0.3, 0.000, 0.2, 1)');
});

test('a short way left never drags on', () => {
  expect(settleAfterRelease(-20, WIDTH, 0.5, 1).durationMs).toBe(180);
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
