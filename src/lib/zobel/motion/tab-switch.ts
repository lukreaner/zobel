import { motionOn } from './on.js';

/**
 * Changing tabs in the phone's bottom bar. Sable freezes the page until the next tab has
 * loaded, fades the old one out, waits, and fades the new one in: a third of a second on top of
 * the loading, for a change that an app makes at once. With Zobel's motion the tab is simply
 * there when it has loaded, eased in by a fade too short to wait for, and the bar marks the
 * tapped tab the moment it is tapped.
 */

/** Whether Sable's own transition between tabs (`src/lib/ui/tab-transition.ts`) stays out of it. */
export function tabsSwitchAtOnce(): boolean {
  return motionOn();
}

const ARRIVE_MS = 110;
const arrivals = new WeakMap<Element, Animation>();

/** Eases in the tab that has just been put on screen: the chats (tab 0) or one of the others. */
export function tabArrived(tab: number): void {
  if (!motionOn()) return;
  const shown =
    tab === 0
      ? document.querySelector('.drawer-track > .navigation-panel .room-nav-content')
      : document.getElementById('main-content');
  // A repeated switch must not flash the whole screen blank or stack fades.
  if (!shown) return;
  arrivals.get(shown)?.cancel();
  const fade = shown.animate({ opacity: [0.85, 1] }, { duration: ARRIVE_MS, easing: 'ease-out' });
  arrivals.set(shown, fade);
}

const RESTORE_MS = 1500;
let restore: ReturnType<typeof setTimeout> | undefined;

function slotOf(tool: Element): number | null {
  const row = tool.closest('.mobile-tools-row');
  const bar = tool.closest<HTMLElement>('.mobile-tools');
  if (!row || !bar) return null;
  const count = Number(bar.style.getPropertyValue('--mobile-slot-count'));
  const { width, left } = row.getBoundingClientRect();
  if (!count || !width) return null;
  const rect = tool.getBoundingClientRect();
  const centre = rect.left + rect.width / 2 - left;
  // The row is laid out from the line's start, which is the right in a right-to-left script.
  const along = getComputedStyle(row).direction === 'rtl' ? width - centre : centre;
  return Math.min(count - 1, Math.max(0, Math.floor((along / width) * count)));
}

function mark(slot: number): void {
  for (const bar of document.querySelectorAll<HTMLElement>('.mobile-tools.selection-active'))
    bar.style.setProperty('--mobile-selected-index', String(slot));
}

/**
 * The marker of the bottom bar goes to a tab the moment it is tapped, not only once that tab
 * has loaded. Sable writes the same place when the tab is there. Should the tap lead nowhere,
 * the marker goes back to the tab that is open.
 */
export function tabTapped(target: Element): void {
  if (!motionOn()) return;
  const tool = target.closest('a.mobile-tool');
  if (!tool || tool.getAttribute('aria-current') === 'page') return;
  const slot = slotOf(tool);
  if (slot === null) return;
  mark(slot);
  clearTimeout(restore);
  restore = setTimeout(() => {
    const open = [...document.querySelectorAll('a.mobile-tool[aria-current="page"]')].find(
      (current) => current.getClientRects().length > 0
    );
    const real = open ? slotOf(open) : null;
    if (real !== null) mark(real);
  }, RESTORE_MS);
}
