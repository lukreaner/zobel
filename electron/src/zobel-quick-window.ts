import type { BrowserWindow, GlobalShortcut, Rectangle } from 'electron';

import { windowStateOnScreen, type WindowState } from './window-state';

const ACCELERATOR = 'CommandOrControl+Shift+Space';

export function quickBounds(area: Rectangle): Rectangle {
  const width = Math.min(440, area.width);
  const height = Math.min(680, area.height);
  return {
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
    width,
    height,
  };
}

interface Previous {
  window: BrowserWindow;
  bounds: WindowState;
  pinned: boolean;
  hidden: boolean;
  minimized: boolean;
}

/**
 * Temporarily resize the signed-in renderer. A second renderer would compete
 * for the core, notification ownership and read receipts. Never save compact
 * bounds as the user's normal desktop layout.
 */
export class QuickWindow {
  #previous: Previous | null = null;
  #registered = false;

  constructor(
    private readonly shortcut: GlobalShortcut,
    private readonly getWindow: () => BrowserWindow | null,
    private readonly currentScreen: () => Rectangle,
    private readonly screens: () => Rectangle[]
  ) {}

  configure(enabled: boolean): boolean {
    if (!enabled) {
      this.restore(false);
      if (this.#registered) this.shortcut.unregister(ACCELERATOR);
      this.#registered = false;
      return true;
    }
    if (this.#registered) return true;
    try {
      this.#registered = this.shortcut.register(ACCELERATOR, () => {
        this.toggle();
      });
    } catch (error) {
      console.debug('[zobel] quick window shortcut unavailable', error);
    }
    return this.#registered;
  }

  normalBounds(window: BrowserWindow): WindowState | undefined {
    return this.#previous?.window === window ? this.#previous.bounds : undefined;
  }

  toggle(): void {
    const window = this.getWindow();
    if (!window || window.isDestroyed()) return;
    if (this.#previous?.window === window) {
      this.restore(true);
      return;
    }
    const previous = {
      window,
      bounds: {
        ...window.getNormalBounds(),
        maximized: window.isMaximized(),
        fullscreen: window.isFullScreen(),
      },
      pinned: window.isAlwaysOnTop(),
      hidden: !window.isVisible(),
      minimized: window.isMinimized(),
    };
    this.#previous = previous;
    const compact = () => {
      if (window.isDestroyed() || previous !== this.#previous) return;
      if (window.isMinimized()) window.restore();
      if (window.isMaximized()) window.unmaximize();
      window.setBounds(quickBounds(this.currentScreen()));
      window.setAlwaysOnTop(true);
      window.show();
      window.focus();
    };
    if (previous.bounds.fullscreen) {
      window.once('leave-full-screen', compact);
      window.setFullScreen(false);
    } else compact();
  }

  restore(visibility: boolean): void {
    const previous = this.#previous;
    if (!previous) return;
    this.#previous = null;
    const { window, bounds } = previous;
    if (window.isDestroyed()) return;
    const normal =
      windowStateOnScreen(bounds, this.screens()) ??
      windowStateOnScreen(
        { ...bounds, x: this.currentScreen().x, y: this.currentScreen().y },
        this.screens()
      );
    window.setAlwaysOnTop(previous.pinned);
    if (normal) window.setBounds(normal);
    if (bounds.maximized) window.maximize();
    if (bounds.fullscreen) window.setFullScreen(true);
    if (visibility && previous.minimized) window.minimize();
    else if (visibility && previous.hidden) window.hide();
  }
}
