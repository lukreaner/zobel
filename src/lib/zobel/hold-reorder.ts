/**
 * Reordering a list by holding an entry and dragging it, as on a phone's home screen. An entry
 * takes part when it holds an element with `data-zobel-reorder` (its key) and
 * `data-zobel-reorder-scope` (entries only move among others of the same scope); the entry
 * itself is the nearest `.menu-item` around it, as Sable's menus draw them.
 *
 * Held still for a moment, the entry lifts and follows the finger, and the others make room.
 * Let go, `onDrop` is told where it went; the tap that ended the drag does nothing else. A move
 * before the entry lifts is a scroll and is left alone.
 */

const HOLD_MS = 380;
const SLOP_PX = 8;

export type Place = 'above' | 'below';

export interface HoldReorderOptions {
  onDrop: (source: string, target: string, place: Place) => void;
}

interface Drag {
  item: HTMLElement;
  key: string;
  others: { item: HTMLElement; key: string; middle: number }[];
  startY: number;
  /** The middle of the entry where it lay when it was lifted. */
  startMiddle: number;
  height: number;
  /** Where the lifted entry would go: index among the others. */
  index: number;
  from: number;
}

function entryOf(
  target: EventTarget | null
): { item: HTMLElement; key: string; scope: string } | null {
  if (!(target instanceof Element)) return null;
  const item = target.closest<HTMLElement>('.menu-item');
  const marker = item?.querySelector<HTMLElement>(':scope [data-zobel-reorder]');
  if (!item || !marker) return null;
  return {
    item,
    key: marker.dataset.zobelReorder ?? '',
    scope: marker.dataset.zobelReorderScope ?? '',
  };
}

/** Starts listening on the page; returns what stops it. */
export function holdToReorder(options: HoldReorderOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pressed: {
    x: number;
    y: number;
    pointerId: number;
    entry: NonNullable<ReturnType<typeof entryOf>>;
  } | null = null;
  let drag: Drag | null = null;
  let swallowClick = false;

  const lift = (): void => {
    if (!pressed) return;
    const { item, key, scope } = pressed.entry;
    const container = item.parentElement;
    if (!container) return;
    const entries = [...container.querySelectorAll<HTMLElement>('.menu-item')]
      .map((element) => ({
        element,
        marker: element.querySelector<HTMLElement>('[data-zobel-reorder]'),
      }))
      .filter(({ marker }) => marker?.dataset.zobelReorderScope === scope);
    const from = entries.findIndex(({ element }) => element === item);
    if (from < 0 || entries.length < 2) return;
    const rect = item.getBoundingClientRect();
    drag = {
      item,
      key,
      startY: pressed.y,
      startMiddle: rect.top + rect.height / 2,
      height: rect.height,
      from,
      index: from,
      others: entries
        .filter(({ element }) => element !== item)
        .map(({ element, marker }) => {
          const box = element.getBoundingClientRect();
          return {
            item: element,
            key: marker?.dataset.zobelReorder ?? '',
            middle: box.top + box.height / 2,
          };
        }),
    };
    item.dataset.zobelLifted = '';
    for (const other of drag.others) other.item.dataset.zobelMaking = '';
  };

  const settle = (): void => {
    if (!drag) return;
    delete drag.item.dataset.zobelLifted;
    drag.item.style.removeProperty('translate');
    for (const other of drag.others) {
      delete other.item.dataset.zobelMaking;
      other.item.style.removeProperty('translate');
    }
    drag = null;
  };

  const down = (event: PointerEvent): void => {
    if (event.button !== 0 || drag) return;
    const entry = entryOf(event.target);
    if (!entry) return;
    pressed = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, entry };
    clearTimeout(timer);
    timer = setTimeout(lift, HOLD_MS);
  };

  const move = (event: PointerEvent): void => {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    if (!drag) {
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > SLOP_PX) {
        clearTimeout(timer);
        pressed = null;
      }
      return;
    }
    const current = drag;
    const dy = event.clientY - current.startY;
    current.item.style.translate = `0 ${String(dy)}px`;
    const middle = current.startMiddle + dy;
    // How many of the others the lifted entry has passed, from the top.
    const before = current.others.filter((other) => other.middle < middle).length;
    current.index = before;
    current.others.forEach((other, position) => {
      // An entry between the old and the new place moves up or down by one.
      const original = position < current.from ? position : position + 1;
      let shift = 0;
      if (original > current.from && position < before) shift = -current.height;
      if (original < current.from && position >= before) shift = current.height;
      if (shift === 0) other.item.style.removeProperty('translate');
      else other.item.style.translate = `0 ${String(shift)}px`;
    });
  };

  const up = (event: PointerEvent): void => {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    clearTimeout(timer);
    pressed = null;
    if (!drag) return;
    // The menu must not take the end of a drag for a choice.
    event.preventDefault();
    event.stopPropagation();
    const { key, index, from, others } = drag;
    settle();
    swallowClick = true;
    setTimeout(() => {
      swallowClick = false;
    }, 400);
    if (event.type === 'pointercancel' || index === from) return;
    // Before the first of the others, or after the one it now follows.
    if (index === 0) options.onDrop(key, others[0].key, 'above');
    else options.onDrop(key, others[index - 1].key, 'below');
  };

  /** While an entry is lifted the finger drags it, not the list. */
  const touchMove = (event: TouchEvent): void => {
    if (drag) event.preventDefault();
  };

  const click = (event: MouseEvent): void => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const menu = (event: Event): void => {
    // A long press would open the browser's own menu over the drag.
    if (pressed || drag) event.preventDefault();
  };

  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener('touchmove', touchMove, { capture: true, passive: false });
  document.addEventListener('click', click, true);
  document.addEventListener('contextmenu', menu, true);
  return () => {
    clearTimeout(timer);
    settle();
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('pointercancel', up, true);
    document.removeEventListener('touchmove', touchMove, true);
    document.removeEventListener('click', click, true);
    document.removeEventListener('contextmenu', menu, true);
  };
}
