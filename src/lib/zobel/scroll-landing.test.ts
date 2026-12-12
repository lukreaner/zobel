// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from 'vitest';

import { edgeStretch } from './edge-stretch.js';
import { messagePhysics } from './message-physics.js';

vi.mock('#lib/settings/preferences.svelte.js', () => ({
  preferences: { zobelMotion: true, messagePhysics: 'medium' },
}));
vi.mock('#lib/ui/motion.js', () => ({ shouldReduceMotion: () => false }));

afterEach(() => {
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
  view.dispatchEvent(new WheelEvent('wheel', { clientY: 100 }));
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
