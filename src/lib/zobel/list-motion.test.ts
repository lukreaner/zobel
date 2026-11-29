import { expect, test } from 'vitest';

import { rowShifts } from './list-motion';

const HEIGHTS = new Map([
  ['a', 60],
  ['b', 60],
  ['c', 80],
  ['d', 60],
]);

test('a chat lifted to the top starts from where it was, and the others from one place up', () => {
  expect(rowShifts(['a', 'b', 'c', 'd'], ['c', 'a', 'b', 'd'], HEIGHTS)).toEqual(
    new Map([
      ['c', 120],
      ['a', -80],
      ['b', -80],
    ])
  );
});

test('rows that stay where they are do not move', () => {
  expect(rowShifts(['a', 'b'], ['a', 'b'], HEIGHTS)).toEqual(new Map());
});

test('rows coming or going are the list scrolling, not chats changing places', () => {
  expect(rowShifts(['a', 'b', 'c'], ['b', 'c', 'd'], HEIGHTS)).toBeNull();
  expect(rowShifts(['a', 'b'], ['a', 'b', 'c'], HEIGHTS)).toBeNull();
});
