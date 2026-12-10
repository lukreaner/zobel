import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/core/context.js');
// Zobel: native animations on, as on a phone with them turned on.
vi.mock('#lib/zobel/motion/scroll-sheet.svelte.js', () => ({ scrollSheetsActive: () => true }));

import '../../../styles.css';
import InAppBanner from './InAppBanner.svelte';
import type { Banner } from './in-app-banners.svelte';

const banner: Banner = {
  roomId: '!room:example.org',
  userId: '@me:example.org',
  eventId: '$one',
  title: 'Room',
  body: 'Bob: hello',
  segments: ['Bob: hello'],
  avatar: null,
  mention: false,
  count: 1,
  revision: 1,
};

function props(overrides: Record<string, unknown> = {}) {
  return {
    banner,
    depth: 0,
    behind: 0,
    behindMentions: 0,
    onopen: vi.fn(),
    ondismiss: vi.fn(),
    onexpand: vi.fn(),
    onreply: vi.fn().mockResolvedValue(undefined),
    onengage: vi.fn(),
    ...overrides,
  };
}

function across(container: HTMLElement): HTMLElement {
  const scroller = container.querySelector<HTMLElement>('.zobel-banner-across.native');
  if (!scroller) throw new Error('No scroll across the banner.');
  return scroller;
}

test('with native animations the banner lies in the middle of a scroll across', async () => {
  const screen = await render(InAppBanner, props());
  const scroller = across(screen.container);
  const card = scroller.querySelector<HTMLElement>('.banner');
  if (!card) throw new Error('No banner.');
  const box = card.getBoundingClientRect();
  const frame = scroller.getBoundingClientRect();
  expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth * 2);
  // The banner is in view, where it would be without the scroll.
  expect(box.left).toBeGreaterThanOrEqual(frame.left);
  expect(box.right).toBeLessThanOrEqual(frame.right);
});

test('scrolled to an empty page and at rest, the banner is gone to that side', async () => {
  const handlers = props();
  const screen = await render(InAppBanner, handlers);
  const scroller = across(screen.container);
  scroller.scrollLeft = scroller.scrollWidth;
  scroller.dispatchEvent(new Event('scrollend'));
  await vi.waitFor(() => {
    expect(handlers.ondismiss).toHaveBeenCalledOnce();
  });
});

test('let go a little way, the banner stays', async () => {
  const handlers = props();
  const screen = await render(InAppBanner, handlers);
  const scroller = across(screen.container);
  const start = scroller.scrollLeft;
  scroller.style.scrollSnapType = 'none';
  scroller.scrollLeft = start + 30;
  scroller.dispatchEvent(new Event('scrollend'));
  expect(handlers.ondismiss).not.toHaveBeenCalled();
  expect(Math.abs(scroller.scrollLeft - start)).toBeLessThan(2);
});

test('a banner behind the front one is no scroll', async () => {
  const screen = await render(InAppBanner, props({ depth: 1 }));
  const scroller = across(screen.container);
  expect(getComputedStyle(scroller).overflowX).toBe('visible');
});
