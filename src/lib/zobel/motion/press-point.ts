/**
 * Where the reader last pressed, touched or right-clicked, so what opens from a long press can
 * appear by the finger (`ZobelMessageFocus.svelte` puts the reactions there). Watched from the
 * start of the app, in the capture phase, before anything else sees the press.
 */
export interface PressPoint {
  x: number;
  y: number;
  at: number;
}

let last: PressPoint | null = null;

function remember(event: PointerEvent | MouseEvent): void {
  last = { x: event.clientX, y: event.clientY, at: performance.now() };
}

/** Starts watching; returns what stops it. */
export function watchPressPoint(): () => void {
  const options = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', remember, options);
  window.addEventListener('contextmenu', remember, options);
  return () => {
    window.removeEventListener('pointerdown', remember, options);
    window.removeEventListener('contextmenu', remember, options);
  };
}

/** The last press, if it was within the last few seconds (a long press takes about half one). */
export function recentPressPoint(maxAgeMs = 3000): PressPoint | null {
  return last && performance.now() - last.at <= maxAgeMs ? last : null;
}
