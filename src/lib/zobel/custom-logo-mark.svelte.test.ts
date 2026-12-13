// @vitest-environment happy-dom
import { render } from '@testing-library/svelte';
import { afterEach, expect, test } from 'vitest';

import SableBrandMark from '#lib/ui/SableBrandMark.svelte';
import wink from './app-icons/wink.svg';

import { customLogo } from './custom-logo.svelte.js';

afterEach(() => {
  customLogo.url = null;
});

test('a logo of your own takes the place of Zobel’s, cut round', () => {
  customLogo.url = 'data:image/png;base64,AAAA';
  const { container } = render(SableBrandMark);
  const img = container.querySelector('img');
  expect(img).toHaveAttribute('src', 'data:image/png;base64,AAAA');
  expect(img).toHaveClass('zobel-own-mark');
  expect(img).not.toHaveClass('zobel-mark');
});

test('without a custom logo the app shows Wink', () => {
  const { container } = render(SableBrandMark);
  expect(container.querySelector('img')).toHaveClass('zobel-mark');
  expect(container.querySelector('img')).toHaveAttribute('src', wink);
});
