// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import { chatDrag, resetChatDrag, startChatDrag } from './chat-drag.svelte.js';

const source = { roomId: '!source', eventId: '$event', forwarded: true };
function pointer(type: string, clientX: number, pointerId = 7) {
  return new PointerEvent(type, {
    pointerId,
    isPrimary: true,
    button: 0,
    clientX,
    clientY: 5,
    bubbles: true,
  });
}
function start(target = '!other') {
  const button = document.createElement('button');
  const destination = document.createElement('div');
  destination.dataset.chatDrop = target;
  const label = destination.appendChild(document.createElement('span'));
  vi.spyOn(document, 'elementFromPoint').mockReturnValue(label);
  button.setPointerCapture = vi.fn();
  button.onpointerdown = (event) => {
    startChatDrag(event, source);
  };
  button.dispatchEvent(pointer('pointerdown', 0));
}

afterEach(() => {
  resetChatDrag();
  vi.restoreAllMocks();
});

test('a drag to another chat only proposes a destination for confirmation', () => {
  start();
  window.dispatchEvent(pointer('pointermove', 3));
  expect(chatDrag.point).toBeNull();
  window.dispatchEvent(pointer('pointermove', 24));
  expect(chatDrag.hover).toBe('!other');
  expect(chatDrag.pending).toBeNull();
  window.dispatchEvent(pointer('pointerup', 24));
  expect(chatDrag.pending).toStrictEqual({ ...source, target: '!other' });
  expect(chatDrag.hover).toBeNull();
  expect(chatDrag.point).toBeNull();
});

test('a click, another finger, the same chat and escape cannot cause a drop', () => {
  start();
  window.dispatchEvent(pointer('pointermove', 30, 8));
  window.dispatchEvent(pointer('pointerup', 30));
  expect(chatDrag.pending).toBeNull();
  start('!source');
  window.dispatchEvent(pointer('pointermove', 20));
  window.dispatchEvent(pointer('pointerup', 20));
  expect(chatDrag.pending).toBeNull();
  start();
  window.dispatchEvent(pointer('pointermove', 20));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  window.dispatchEvent(pointer('pointerup', 20));
  expect(chatDrag.pending).toBeNull();
  expect(chatDrag.point).toBeNull();
});
