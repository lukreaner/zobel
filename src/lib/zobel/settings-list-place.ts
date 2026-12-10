import type { Attachment } from 'svelte/attachments';

/**
 * Where the list of the settings was scrolled to. On a phone Sable takes the list away while a
 * page of the settings is open and builds it anew on the way back, at its top: whoever went into
 * a page far down had to find their place again. The list now comes back where it was.
 */
export interface ListPlace {
  top: number;
}

/** How many frames the list may take to be long enough again. */
const TRIES = 10;

/** Keeps the place of the list inside `aside` in `place`, and goes back to it when built anew. */
export function keepListPlace(place: ListPlace): Attachment<HTMLElement> {
  return (aside) => {
    const list = aside.querySelector<HTMLElement>('.settings-nav-list');
    if (!list) return;
    let frame: number | undefined;
    let tries = TRIES;
    const restore = (): void => {
      frame = undefined;
      list.scrollTop = place.top;
      if (Math.abs(list.scrollTop - place.top) > 1 && --tries > 0) {
        frame = requestAnimationFrame(restore);
      }
    };
    if (place.top > 0) restore();
    const save = (): void => {
      place.top = list.scrollTop;
    };
    list.addEventListener('scroll', save, { passive: true });
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      list.removeEventListener('scroll', save);
    };
  };
}
