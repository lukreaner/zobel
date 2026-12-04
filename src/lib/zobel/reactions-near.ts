/**
 * A message's right-click menu (Sable's `MessageContextMenu.svelte`) opens at the pointer with
 * the reactions at its top. Near the bottom of the window the menu is pushed up, which put the
 * reactions far from the pointer. Once it is open, this looks where they are: further than a
 * short reach from the pointer, they float just above it (`data-zobel-reactions="float"`, placed
 * by `--zobel-strip-x`/`-y`; `sable-fixes.css`), still inside the menu, so a click is the
 * menu's.
 */
const FRAMES = 20;
/** How far the reactions may be from the pointer before they come to it. */
const REACH = 72;
const GAP = 12;
const MARGIN = 8;
/** Frames the strip follows the menu after it floated out of it. */
const SETTLE_FRAMES = 12;

/** Where the floating reactions go: just above the pointer, measured from the menu. */
function placeStrip(
  menu: HTMLElement,
  strip: HTMLElement,
  pointer: { x: number; y: number }
): void {
  const box = menu.getBoundingClientRect();
  const { width, height } = strip.getBoundingClientRect();
  const left = Math.min(
    Math.max(pointer.x - width / 2, MARGIN),
    window.innerWidth - MARGIN - width
  );
  const top = Math.max(pointer.y - GAP - height, MARGIN);
  // Measured from the start of the line: from the right where the script runs from the right.
  const rtl = getComputedStyle(menu).direction === 'rtl';
  const start = rtl ? box.right - (left + width) : left - box.left;
  menu.style.setProperty('--zobel-strip-x', `${String(start)}px`);
  menu.style.setProperty('--zobel-strip-y', `${String(top - box.top)}px`);
}

export function reactionsNearPointer(
  menu: HTMLElement,
  pointer: { x: number; y: number }
): boolean {
  if (menu.getBoundingClientRect().height === 0) return false;
  const strip = menu.querySelector<HTMLElement>('.quick-strip');
  if (!strip) return true;
  const own = strip.getBoundingClientRect();
  if (Math.abs(own.top + own.height / 2 - pointer.y) <= REACH) return true;
  menu.dataset.zobelReactions = 'float';
  placeStrip(menu, strip, pointer);
  // Out of the menu's flow the strip makes it shorter, and the menu is placed anew; follow it.
  let frames = SETTLE_FRAMES;
  const follow = (): void => {
    if (!menu.isConnected) return;
    placeStrip(menu, strip, pointer);
    frames -= 1;
    if (frames > 0) requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  return true;
}

/** Watches right-clicks for the menu they open; returns what stops it. */
export function watchMessageMenus(): () => void {
  let frame = 0;
  const opened = (event: MouseEvent): void => {
    cancelAnimationFrame(frame);
    let left = FRAMES;
    const look = (): void => {
      const menu = document.querySelector<HTMLElement>(
        '.menu-surface.message-menu:not([data-zobel-reactions])'
      );
      if (menu && menu.getBoundingClientRect().height > 0) {
        // Measured once it has grown in: while it scales, its box is not where it ends up.
        void Promise.all(menu.getAnimations().map((animation) => animation.finished))
          .catch(() => undefined)
          .then(() => reactionsNearPointer(menu, { x: event.clientX, y: event.clientY }));
        return;
      }
      left -= 1;
      if (left > 0) frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
  };
  window.addEventListener('contextmenu', opened, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('contextmenu', opened);
  };
}
