import { on } from 'svelte/events';

import { hapticFeedback } from '#lib/platform/haptics.js';
import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';
import { shouldReduceMotion } from '#lib/ui/motion.js';
import { tabTapped } from './motion/tab-switch.js';

const PRESSED = 'data-zobel-pressed';
const PRESSED_MS = 900;
/** Controls that answer a tap with a tick, as the system's own switches do. */
const TICKS = '[role="switch"], .reaction, .quick-reaction, .composer-send';
const LEAVE_MS = 140;
/** If the chat has not changed by then, the old one comes back into view. */
const LEAVE_GUARD_MS = 700;

let leaving: Animation | undefined;
let guard: ReturnType<typeof setTimeout> | undefined;

/** Lets the messages of a chat that was faded out for a change of chat show again. */
export function endChatLeave(): void {
  clearTimeout(guard);
  leaving?.cancel();
  leaving = undefined;
}

/**
 * Where the chat stands next to the list, picking another chat cuts from one to the other. The
 * old messages fade out the moment the row is tapped, and the new ones fade in when they are
 * there (`list-motion.ts`), so one chat dissolves into the next.
 */
function leaveChat(): void {
  const messages = document.querySelector('#main-content .timeline-viewport');
  if (!messages || shouldReduceMotion()) return;
  endChatLeave();
  leaving = messages.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: LEAVE_MS,
    easing: 'ease-in',
    fill: 'forwards',
  });
  guard = setTimeout(endChatLeave, LEAVE_GUARD_MS);
}

/**
 * What a tap feels like: the chat row that was tapped stays pressed until its chat is there
 * (`motion.css` draws it), the chat next to the list fades out for the next one, and switches and
 * reactions answer with a short tick.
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
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const row = target.closest<HTMLElement>('.room-list a.room-row');
      const opens = row !== null && row.getAttribute('aria-current') !== 'page';
      if (opens && matchesAppLayout()) leaveChat();
      if (!matchMedia('(pointer: coarse)').matches) return;
      tabTapped(target);
      release();
      if (opens) {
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
    endChatLeave();
  };
}
