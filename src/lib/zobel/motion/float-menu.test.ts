import { expect, test } from 'vitest';

import { clearOfBars } from './float-menu.js';

const sable = { top: 8, right: 8, bottom: 8, left: 8 };

test('a floating menu keeps clear of the status bar and the navigation bar', () => {
  expect(clearOfBars(sable, { top: 32, right: 0, bottom: 24, left: 0 }, 8)).toEqual({
    top: 40,
    right: 8,
    bottom: 32,
    left: 8,
  });
});

test('Sable’s padding wins where it is larger, as over the keyboard or below a title bar', () => {
  expect(
    clearOfBars(
      { top: 40, right: 8, bottom: 328, left: 8 },
      { top: 32, right: 0, bottom: 0, left: 0 },
      8
    )
  ).toEqual({ top: 40, right: 8, bottom: 328, left: 8 });
});

test('a phone held sideways keeps the menu off the side with the camera', () => {
  expect(clearOfBars(sable, { top: 0, right: 0, bottom: 0, left: 44 }, 8).left).toBe(52);
});
