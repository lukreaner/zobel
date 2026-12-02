// @vitest-environment happy-dom
import { expect, test } from 'vitest';

import { squareCrop } from './custom-logo.svelte.js';

test('a picture is cut to the square in its middle', () => {
  expect(squareCrop(400, 200)).toEqual({ x: 100, y: 0, size: 200 });
  expect(squareCrop(300, 500)).toEqual({ x: 0, y: 100, size: 300 });
  expect(squareCrop(256, 256)).toEqual({ x: 0, y: 0, size: 256 });
});
