import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { motionTracking } from './motion/tracking.svelte.js';
import Harness from './FloatMenu.test.svelte';
import './motion.css';

vi.mock('#lib/platform/overlay-back.svelte.js', () => ({ holdOverlayBack: vi.fn() }));

const root = document.documentElement;
const original = preferences.zobelMotion;
afterEach(() => {
  preferences.zobelMotion = original;
  delete root.dataset.zobelMotion;
  root.style.removeProperty('--text-scale');
});

async function checkMenu(index: number) {
  const menu = page.getByRole('menu').nth(index);
  await expect.element(menu).toBeVisible();
  const surface = menu.element();
  expect(surface).toHaveClass('menu-floats');
  await expect.poll(() => surface.getBoundingClientRect().top).toBeGreaterThan(0);
  const box = surface.getBoundingClientRect();
  expect.soft(box.left).toBeGreaterThanOrEqual(7.5);
  expect.soft(box.right).toBeLessThanOrEqual(404.5);
  const rows = surface.querySelector('.menu-scroll-content');
  expect(rows).not.toBeNull();
  expect(rows?.scrollWidth).toBe(rows?.clientWidth);
}

for (const scale of [1, 1.2]) {
  test.each([12, 213, 400])('menu and submenu at x=%i, text ×' + String(scale), async (x) => {
    await page.viewport(412, 915);
    root.dataset.zobelMotion = 'on';
    root.style.setProperty('--text-scale', String(scale));
    preferences.zobelMotion = true;
    motionTracking.start();
    await render(Harness, { x });
    await checkMenu(0);
    await userEvent.click(page.getByText('Benachrichtigungen', { exact: true }));
    await checkMenu(1);
  });
}
