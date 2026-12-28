import { on } from 'svelte/events';

export interface ChatDrag {
  roomId: string;
  eventId: string;
  forwarded: boolean;
}

// Only an in-app pointer interaction can create a drop. Never put a Matrix
// event, attachment or decrypted message into the operating system clipboard.
export const chatDrag = $state<{
  hover: string | null;
  point: { x: number; y: number } | null;
  pending: (ChatDrag & { target: string }) | null;
}>({ hover: null, point: null, pending: null });

let cancel: (() => void) | undefined;

export function resetChatDrag(): void {
  cancel?.();
  chatDrag.pending = null;
}

export function startChatDrag(event: PointerEvent, source: ChatDrag): void {
  if (event.button !== 0 || !event.isPrimary || !source.roomId || !source.eventId) return;
  event.stopPropagation();
  resetChatDrag();
  const { pointerId, clientX, clientY } = event;
  const controller = new AbortController();
  const opts = { capture: true, signal: controller.signal };
  const button = event.currentTarget as HTMLElement;
  button.setPointerCapture(pointerId);
  let dragged = false;

  function targetAt(pointer: PointerEvent): string | null {
    const target = document
      .elementFromPoint(pointer.clientX, pointer.clientY)
      ?.closest<HTMLElement>('[data-chat-drop]')?.dataset.chatDrop;
    return target && target !== source.roomId ? target : null;
  }

  function stop(): void {
    controller.abort();
    chatDrag.hover = null;
    chatDrag.point = null;
    cancel = undefined;
    if (dragged) {
      // A synthesized click after releasing a drag must neither open the room
      // nor invoke the handle's normal, keyboard-accessible forward action.
      const off = on(
        window,
        'click',
        (click) => {
          if (click.detail === 0 || !click.composedPath().includes(button)) return;
          click.preventDefault();
          click.stopImmediatePropagation();
        },
        { capture: true, once: true }
      );
      setTimeout(off, 250);
    }
  }

  cancel = stop;
  on(
    window,
    'pointermove',
    (pointer) => {
      if (pointer.pointerId !== pointerId) return;
      if (!dragged && Math.hypot(pointer.clientX - clientX, pointer.clientY - clientY) < 8) return;
      dragged = true;
      chatDrag.point = { x: pointer.clientX, y: pointer.clientY };
      chatDrag.hover = targetAt(pointer);
    },
    opts
  );
  on(
    window,
    'pointerup',
    (pointer) => {
      if (pointer.pointerId !== pointerId) return;
      const target = dragged && targetAt(pointer);
      stop();
      if (target) chatDrag.pending = { ...source, target };
    },
    opts
  );
  on(
    window,
    'pointercancel',
    (pointer) => {
      if (pointer.pointerId === pointerId) stop();
    },
    opts
  );
  on(window, 'blur', stop, { signal: controller.signal });
  on(
    window,
    'keydown',
    (key) => {
      if (key.key === 'Escape') stop();
    },
    opts
  );
}
