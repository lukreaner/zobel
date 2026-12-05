import { preferences } from '#lib/settings/preferences.svelte.js';

import { motionTracking } from './tracking.svelte.js';

/**
 * Whether a menu on a phone opens where the finger is, growing out of what was touched, instead
 * of as a sheet from the bottom edge. Sable's `ActionMenu.svelte` asks; `motion.css` gives the
 * floating menu rows a finger can hit and the way it grows. Part of Zobel's motion (Appearance →
 * Motion), so turning that off brings Sable's sheets back.
 */
export function menusFloat(): boolean {
  return motionTracking.started && preferences.zobelMotion;
}

type Sides = Record<'top' | 'right' | 'bottom' | 'left', number>;

/**
 * The room a floating menu keeps from the screen's edges: at least `gap` past the system's bars
 * (`insets`), and never less than `padding`, which Sable works out for its title bar and the
 * keyboard. A menu opened from a chat high up the list would otherwise slide under Android's
 * status bar, where its first rows cannot be tapped.
 */
export function clearOfBars(padding: Sides, insets: Sides, gap: number): Sides {
  return {
    top: Math.max(padding.top, insets.top + gap),
    right: Math.max(padding.right, insets.right + gap),
    bottom: Math.max(padding.bottom, insets.bottom + gap),
    left: Math.max(padding.left, insets.left + gap),
  };
}

let probe: HTMLElement | undefined;

/** The safe area as pixels, which a script only gets by measuring something that uses it. */
export function safeInsets(): Sides {
  if (typeof document === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 };
  if (!probe?.isConnected) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;width:0;height:0;' +
      'padding:var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)';
    document.body.append(probe);
  }
  const styles = getComputedStyle(probe);
  const px = (value: string): number => Number.parseFloat(value) || 0;
  return {
    top: px(styles.paddingTop),
    right: px(styles.paddingRight),
    bottom: px(styles.paddingBottom),
    left: px(styles.paddingLeft),
  };
}

/** Sable's `collisionPadding(gap)` for a menu, kept clear of the system's bars while it floats. */
export function floatPadding(padding: Sides, floats: boolean | undefined, gap = 8): Sides {
  return floats === true ? clearOfBars(padding, safeInsets(), gap) : padding;
}
