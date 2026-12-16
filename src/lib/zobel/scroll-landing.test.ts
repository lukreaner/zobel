// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from 'vitest';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { edgeStretch } from './edge-stretch.js';
import * as quality from './live-chats/quality.svelte.js';
import { messagePhysics } from './message-physics.js';

vi.mock('#lib/settings/preferences.svelte.js', () => ({
  preferences: {
    zobelMotion: true,
    messagePhysics: 'medium',
    elasticScroll: true,
    liveChatQuality: 'high',
  },
}));
vi.mock('#lib/ui/motion.js', () => ({ shouldReduceMotion: () => false }));

afterEach(() => {
  preferences.liveChatQuality = 'high';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function chat() {
  const view = document.createElement('div');
  const list = document.createElement('div');
  list.className = 'window-rows';
  view.append(list);
  document.body.append(view);
  Object.defineProperties(view, {
    clientHeight: { value: 800 },
    scrollHeight: { value: 1600 },
    scrollTop: { value: 0, writable: true },
  });
  let now = 1000;
  let frame: FrameRequestCallback | undefined;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    frame = undefined;
  });
  function step() {
    now += 16;
    const run = frame;
    frame = undefined;
    run?.(now);
  }
  function scroll(top: number) {
    view.scrollTop = top;
    view.dispatchEvent(new Event('scroll'));
  }
  return { view, list, step, scroll, pending: () => frame !== undefined };
}

test.each([0, 800])('only one spring lands a chat at %i', (end) => {
  vi.stubGlobal('navigator', { userAgent: 'Android' });
  const { view, step, scroll, pending } = chat();
  const stop = edgeStretch(view);
  view.dispatchEvent(new WheelEvent('wheel'));
  scroll(400);
  step();
  view.dataset.zobelSwinging = '';
  scroll(end);
  expect(pending()).toBe(false);

  delete view.dataset.zobelSwinging;
  step();
  scroll(400);
  step();
  scroll(end);
  expect(pending()).toBe(true);
  stop?.();
});

test('a remeasured bubble can return to zero before the scroll settles', () => {
  const { view, list, step, scroll, pending } = chat();
  const row = document.createElement('div');
  const message = document.createElement('div');
  const bubble = document.createElement('div');
  message.className = 'message';
  bubble.className = 'message-content';
  list.append(row);
  row.append(message);
  message.append(bubble);
  let top = 600;
  Object.defineProperty(row, 'offsetTop', { get: () => top });
  let measure = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        measure = callback;
      }
      observe() {}
      disconnect() {}
    }
  );
  const stop = messagePhysics(view);
  measure();
  scroll(10);
  expect(pending()).toBe(false);
  view.dispatchEvent(new MouseEvent('wheel', { clientY: 100 }));
  scroll(20);
  step();
  scroll(60);
  step();
  const displaced = bubble.style.translate;
  expect(displaced).toContain('px');
  top = 2100;
  measure();
  step();
  expect(bubble.style.translate).not.toBe(displaced);
  expect(pending()).toBe(true);
  stop?.();
  expect(bubble.style.translate).toBe('');
});

test('scrolling a window of chats reads no heights until chats actually reorder', async () => {
  const { reorderSmoothly } = await import('./list-motion.js');
  const list = document.createElement('div');
  const height = vi.fn(() => 60);
  const animate = vi.fn();
  const row = (key: string) => {
    const wrap = document.createElement('div');
    wrap.className = 'window-row';
    const item = document.createElement('div');
    item.dataset.rowKey = key;
    wrap.append(item);
    Object.defineProperty(wrap, 'offsetHeight', { get: height });
    wrap.animate = animate;
    return wrap;
  };
  document.body.append(list);
  list.append(row('a'), row('b'), row('c'));
  const stop = reorderSmoothly(list);
  for (let index = 0; index < 20; index += 1) {
    list.firstElementChild?.remove();
    list.append(row(String(index)));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(height).not.toHaveBeenCalled();
  expect(animate).not.toHaveBeenCalled();
  const last = list.lastElementChild;
  if (last) list.prepend(last);
  await vi.waitFor(() => {
    expect(animate).toHaveBeenCalledTimes(3);
  });
  expect(height).toHaveBeenCalledTimes(3);
  stop?.();
});

function mountedChat(end: number) {
  const ui = chat();
  const { view, list } = ui;
  vi.spyOn(list, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, -view.scrollTop, 320, 1600)
  );
  const row = document.createElement('div');
  row.innerHTML =
    '<article class="message layout-bubble"><div class="message-content"></div></article>';
  list.append(row);
  Object.defineProperties(row, { offsetTop: { value: end + 370 }, offsetHeight: { value: 60 } });
  const bubble = row.querySelector<HTMLElement>('.message-content');
  if (!bubble) throw new Error('Missing message');
  let measure = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(fn: () => void) {
        measure = fn;
      }
      observe() {}
      disconnect() {}
    }
  );
  const stop = messagePhysics(view);
  measure();
  const wheel = (y: number) => view.dispatchEvent(new MouseEvent('wheel', { clientY: y }));
  const displacement = () => Number.parseFloat(bubble.style.translate.split(' ')[1] ?? '0');
  return { ...ui, measure, bubble, displacement, wheel, stop };
}

test.each([0, 800])(
  'the approach survives a clipped final step and a fresh measurement at %i',
  (end) => {
    const { scroll, step, measure, pending, wheel, displacement, view, bubble, stop } =
      mountedChat(end);
    const direction = end ? 1 : -1;
    scroll(end - direction * 85);
    wheel(400);
    scroll(end - direction * 3);
    step();
    scroll(end);
    measure();
    const positions = [];
    for (let i = 0; i < 80; i++) {
      step();
      positions.push(displacement() * direction);
    }
    expect(Math.min(...positions.slice(0, 12))).toBeLessThan(-10);
    expect(Math.max(...positions.slice(15, 30))).toBeGreaterThan(1);
    expect(view.scrollTop).toBe(end);
    expect(bubble.style.translate).toBe('');
    expect(bubble.style.scale).toBe('');
    expect(pending()).toBe(false);
    stop?.();
  }
);

test('one wheel event can land a bubble but a programmatic jump cannot', () => {
  const { scroll, step, pending, wheel, displacement, view, stop } = mountedChat(800);
  scroll(750);
  expect(pending()).toBe(false);
  wheel(400);
  scroll(800);
  expect(view.dataset.zobelSwinging).toBeDefined();
  step();
  expect(displacement()).toBeLessThan(0);
  scroll(0);
  expect(pending()).toBe(false);
  expect(view.dataset.zobelSwinging).toBeUndefined();
  stop?.();
});

test('intense changes normal travel, preserving the original spring when switched off', () => {
  const { scroll, step, wheel, displacement, stop } = mountedChat(0);
  const distance = (level: 'off' | 'standard' | 'high') => {
    preferences.liveChatQuality = level;
    scroll(0);
    wheel(100);
    scroll(24);
    step();
    const result = displacement();
    for (let i = 0; i < 80; i++) step();
    return result;
  };
  const original = distance('off');
  const standard = distance('standard');
  const intense = distance('high');
  expect(original).toBeGreaterThan(0);
  expect(standard).toBeGreaterThan(original);
  expect(intense).toBeGreaterThan(standard * 1.75);
  stop?.();
});

test('intense rebounds much further than standard at the same approach speed', () => {
  const { scroll, step, wheel, displacement, pending, stop } = mountedChat(800);
  function rebound(level: 'standard' | 'high' | 'auto') {
    preferences.liveChatQuality = level;
    scroll(700);
    wheel(400);
    scroll(795);
    step();
    scroll(800);
    let overshoot = 0;
    for (let i = 0; i < 80; i++) {
      step();
      overshoot = Math.max(overshoot, -displacement());
    }
    expect(pending()).toBe(false);
    return overshoot;
  }
  const standard = rebound('standard');
  const intense = rebound('high');
  expect(standard).toBeGreaterThan(5);
  expect(intense).toBeGreaterThan(standard * 1.7);
  expect(intense).toBeLessThan(32);
  vi.spyOn(quality, 'liveQuality').mockReturnValue(3);
  expect(rebound('auto')).toBe(standard);
  stop?.();
});
