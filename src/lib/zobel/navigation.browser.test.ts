import { createRawSnippet, tick } from 'svelte';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { page as route, visit } from '#lib/test-support/app-state.js';
import Tabs from '#lib/ui/Tabs.svelte';
import { messagePhysics } from './message-physics.js';
import { followBackGesture } from './motion/back-gesture.js';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateReducedMotion: (motion: 'reduce' | 'no-preference') => Promise<void>;
  }
}

const original = {
  reducedMotion: preferences.reducedMotion,
  zobelMotion: preferences.zobelMotion,
  messagePhysics: preferences.messagePhysics,
};
afterEach(async () => {
  Object.assign(preferences, original);
  delete document.documentElement.dataset.zobelMotion;
  await commands.emulateReducedMotion('reduce');
});

async function tabs() {
  await page.viewport(390, 790);
  const { container } = await render(Tabs, {
    tabs: ['Members', 'Files', 'Threads'].map((label) => ({
      value: label,
      label,
      body: createRawSnippet(() => ({ render: () => '<p>' + label + ' panel</p>' })),
    })),
    value: 'Members',
  });
  container.style.cssText = 'position:fixed;inset:0;width:390px;height:790px';
  await new Promise<void>((done) =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        done();
      })
    )
  );
}

test('reduced motion leaves only the selected tab mounted', async () => {
  await tabs();
  await page.getByRole('tab', { name: 'Files' }).click();
  await expect.element(page.getByText('Files panel')).toBeVisible();
  expect(document.querySelectorAll('.tabs-content')).toHaveLength(1);
});

test('two taps before paint only commit the most recent tab', async () => {
  await commands.emulateReducedMotion('no-preference');
  preferences.reducedMotion = false;
  await tabs();
  const buttons = document.querySelectorAll<HTMLButtonElement>('.tab');
  expect(document.querySelector('.tabs-viewport')?.clientWidth).toBe(390);
  buttons[1].click();
  await tick();
  buttons[2].click();
  await tick();
  expect(
    Array.from(document.querySelectorAll('.tabs-content'), (el) => el.textContent.trim())
  ).toEqual(['Members panel', 'Threads panel']);
  await expect
    .element(page.getByRole('tab', { name: 'Threads' }))
    .toHaveAttribute('aria-selected', 'true');
  await vi.waitFor(() => {
    expect(document.querySelectorAll('.tabs-content')).toHaveLength(1);
  });
  await expect.element(page.getByText('Threads panel')).toBeVisible();
});

async function startBack() {
  await commands.emulateReducedMotion('no-preference');
  document.documentElement.dataset.zobelMotion = 'on';
  const view = document.createElement('div');
  view.className = 'drawer-viewport';
  view.style.width = '390px';
  const track = document.createElement('div');
  track.className = 'drawer-track';
  track.style.width = '780px';
  const panel = document.createElement('div');
  panel.className = 'navigation-panel';
  track.append(panel);
  view.append(track);
  document.body.append(view);
  const started = vi.fn();
  const cancelled = vi.fn();
  view.addEventListener('touchstart', started);
  view.addEventListener('touchcancel', cancelled);
  const stop = followBackGesture();
  onTestFinished(() => {
    stop();
    view.remove();
  });
  const gesture = window.__zobelBack;
  if (!gesture) throw new Error('Expected touch support');
  gesture.start(0, 0, 50, 0);
  gesture.move(0, 100, 50, 0.3);
  return { gesture, started, cancelled, track };
}

test('a bottom tab never previews a chat drawer on Android Back', async () => {
  visit('/inbox');
  route.state.tabBack = true;
  const { gesture, started } = await startBack();
  expect(started).not.toHaveBeenCalled();
  expect(gesture.end(vi.fn())).toBe(false);
});

test('a gesture started in a chat cannot pop a newly opened page', async () => {
  visit('/rooms/one');
  route.state.mobileDrawerBack = true;
  const { gesture, started, cancelled } = await startBack();
  expect(started).toHaveBeenCalledOnce();
  visit('/profile');
  const back = vi.fn();
  expect(gesture.end(back)).toBe(true);
  expect(cancelled).toHaveBeenCalledOnce();
  expect(back).not.toHaveBeenCalled();
});

test.each([0, 800])('messages swing on the way to %i and return to rest', async (end) => {
  await commands.emulateReducedMotion('no-preference');
  preferences.reducedMotion = false;
  preferences.zobelMotion = true;
  preferences.messagePhysics = 'medium';
  preferences.liveChatQuality = 'standard';
  preferences.elasticScroll = true;
  onTestFinished(() => {
    preferences.liveChatQuality = 'auto';
  });
  const view = document.createElement('div');
  view.style.cssText = 'height:400px;width:320px;overflow:auto;position:fixed;top:0';
  const list = document.createElement('div');
  list.className = 'window-rows';
  list.style.position = 'relative';
  const bubbles = Array.from({ length: 12 }, () => {
    const row = document.createElement('div');
    row.style.height = '100px';
    const message = document.createElement('div');
    message.className = 'message layout-bubble';
    const bubble = document.createElement('div');
    bubble.className = 'message-content';
    bubble.textContent = 'Message';
    message.append(bubble);
    row.append(message);
    list.append(row);
    return bubble;
  });
  view.append(list);
  document.body.append(view);
  const stop = messagePhysics(view);
  onTestFinished(() => {
    stop?.();
    view.remove();
  });
  const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
  await frame();
  await frame();
  for (const top of [400, (400 + end) / 2, end]) {
    view.dispatchEvent(new WheelEvent('wheel', { clientY: 40, deltaY: top - view.scrollTop }));
    view.scrollTop = top;
    await frame();
    await frame();
  }
  expect(bubbles.some((bubble) => bubble.style.translate !== '')).toBe(true);
  expect(bubbles.some((bubble) => bubble.style.scale !== '')).toBe(true);
  expect(view.dataset.zobelSwinging).toBeDefined();
  await vi.waitFor(
    () => {
      expect(view.dataset.zobelSwinging).toBeUndefined();
    },
    { timeout: 3000 }
  );
  expect(bubbles.every((bubble) => bubble.style.translate === '')).toBe(true);
  expect(bubbles.every((bubble) => bubble.style.scale === '')).toBe(true);
  expect(view.scrollTop).toBe(end);
});

test('a strong fling leaves the scroll extent unchanged even with a small footer', async () => {
  await commands.emulateReducedMotion('no-preference');
  preferences.reducedMotion = false;
  preferences.zobelMotion = true;
  preferences.messagePhysics = 'strong';
  preferences.liveChatQuality = 'high';
  preferences.elasticScroll = true;
  const view = document.createElement('div');
  view.style.cssText = 'height:400px;width:320px;overflow:auto;position:fixed;top:0';
  const list = document.createElement('div');
  list.className = 'window-rows';
  list.style.cssText = 'position:relative;padding-bottom:8px';
  list.innerHTML =
    '<div><div class="message layout-bubble"><div class="message-content" style="height:60px">Hi</div></div></div>'.repeat(
      20
    );
  view.append(list);
  document.body.append(view);
  const height = view.scrollHeight;
  const end = height - view.clientHeight;
  view.scrollTop = end - 130;
  const stop = messagePhysics(view);
  onTestFinished(() => {
    stop?.();
    view.remove();
    preferences.liveChatQuality = 'auto';
  });
  const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
  await frame();
  await frame();
  view.dispatchEvent(new WheelEvent('wheel', { clientY: 10, deltaY: 125 }));
  view.scrollTop = end - 5;
  await frame();
  await frame();
  const bubble = list.lastElementChild?.querySelector<HTMLElement>('.message-content');
  if (!bubble) throw new Error('Missing bubble');
  expect(bubble.style.translate).toBe('0px 8px');
  expect(view.scrollHeight).toBe(height);
  view.scrollTop = end;
  await expect.poll(() => Number.parseFloat(bubble.style.translate.split(' ')[1])).toBeLessThan(-5);
  expect(view.scrollTop).toBe(end);
  expect(view.scrollHeight).toBe(height);
});

test('a second Back while the chat slides away does not pop two pages', async () => {
  visit('/rooms/one');
  route.state.mobileDrawerBack = true;
  const { gesture, track, started } = await startBack();
  const back = vi.fn(() => {
    track.classList.add('open');
  });
  expect(gesture.end(back)).toBe(true);
  gesture.start(0, 0, 50, 0);
  expect(started).toHaveBeenCalledOnce();
  expect(gesture.end(back)).toBe(true);
  await vi.waitFor(() => {
    expect(back).toHaveBeenCalledOnce();
  });
});
