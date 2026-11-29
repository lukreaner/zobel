import { on } from 'svelte/events';

import { hapticFeedback } from '#lib/platform/haptics.js';

const PRESSED = 'data-zobel-pressed';
const PRESSED_MS = 900;
/** Controls that answer a tap with a tick, as the system's own switches do. */
const TICKS = '[role="switch"], .reaction';

/**
 * What a tap feels like on a touch screen: the chat row that was tapped stays pressed until its
 * chat is there (`motion.css` draws it), and switches and reactions answer with a short tick.
 */
export function listenForTaps(): () => void {
  let pressed: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const release = (): void => {
    clearTimeout(timer);
    pressed?.removeAttribute(PRESSED);
    pressed = null;
  };

  const stop = on(
    document,
    'click',
    (event) => {
      if (!matchMedia('(pointer: coarse)').matches) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      release();
      const row = target.closest<HTMLElement>('a.room-row');
      if (row && row.getAttribute('aria-current') !== 'page') {
        pressed = row;
        row.setAttribute(PRESSED, '');
        timer = setTimeout(release, PRESSED_MS);
      }
      if (target.closest(TICKS)) hapticFeedback('light');
    },
    { capture: true }
  );
  return () => {
    stop();
    release();
  };
}
