import type { BrowserWindow, GlobalShortcut } from 'electron';
import { expect, test, vi } from 'vitest';

import { QuickWindow, quickBounds } from './zobel-quick-window';

const area = { x: -1600, y: 30, width: 1600, height: 900 };
const original = { x: -1450, y: 40, width: 1000, height: 820 };

function setup() {
  const shortcut = { register: vi.fn().mockReturnValue(true), unregister: vi.fn() };
  const host = {
    isDestroyed: () => false,
    isVisible: () => false,
    isMinimized: () => false,
    isMaximized: () => false,
    isAlwaysOnTop: () => false,
    isFullScreen: () => false,
    getNormalBounds: () => original,
    setBounds: vi.fn(),
    setAlwaysOnTop: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    hide: vi.fn(),
  };
  const window = host as unknown as BrowserWindow;
  const quick = new QuickWindow(
    shortcut as unknown as GlobalShortcut,
    () => window,
    () => area,
    () => [area]
  );
  return { shortcut, host, window, quick };
}

test('compact bounds stay on the display where the shortcut was pressed', () => {
  expect(quickBounds(area)).toEqual({ x: -1020, y: 140, width: 440, height: 680 });
  const small = { x: 15, y: 60, width: 402, height: 512 };
  expect(quickBounds(small)).toEqual(small);
});

test('the shortcut preserves the original bounds, visibility and pinning', () => {
  const { shortcut, host, quick, window } = setup();
  quick.configure(true);
  quick.configure(true);
  expect(shortcut.register).toHaveBeenCalledOnce();
  const press = shortcut.register.mock.calls[0][1] as () => void;
  press();
  expect(host.setBounds).toHaveBeenLastCalledWith(quickBounds(area));
  expect(quick.normalBounds(window)).toMatchObject(original);
  expect(host.setAlwaysOnTop).toHaveBeenLastCalledWith(true);
  expect(host.show).toHaveBeenCalledOnce();
  press();
  expect(host.setBounds).toHaveBeenLastCalledWith(expect.objectContaining(original));
  expect(host.hide).toHaveBeenCalledOnce();
  expect(host.setAlwaysOnTop).toHaveBeenLastCalledWith(false);
  expect(quick.normalBounds(window)).toBeUndefined();
  quick.configure(false);
  expect(shortcut.unregister).toHaveBeenCalledExactlyOnceWith('CommandOrControl+Shift+Space');
});

test('a shortcut owned by another app stays untouched', () => {
  const { shortcut, quick } = setup();
  shortcut.register.mockReturnValue(false);
  expect(quick.configure(true)).toBe(false);
  quick.configure(false);
  expect(shortcut.unregister).not.toHaveBeenCalled();
});
