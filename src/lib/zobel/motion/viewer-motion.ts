import { on } from 'svelte/events';

import { motionOn } from './on.js';
import { springCurve, SPRINGS } from './spring.js';

/**
 * A picture opens out of its place in the chat and goes back into it. Sable's viewer
 * (`MediaViewer.svelte`) is there in one step and gone in one step, with nothing to say where
 * the picture came from.
 *
 * Nothing in the viewer is changed for this. The module watches for the viewer to be put into
 * the page and taken out of it. When it comes, a copy of the picture that was tapped flies from
 * there to where the viewer shows it, and gives way to the real one once that has loaded. When
 * it goes, the viewer's own picture, which is still whole though no longer in the page, flies
 * back to the picture in the chat, if that is in sight.
 */

const FLY = springCurve(SPRINGS.surface);
const FADE_MS = 200;
/** A tap older than this did not open the viewer that appears now. */
const TAP_FRESH_MS = 1200;
const LAYER = 'calc(var(--layer-overlay, 1000) + 200)';

interface Tapped {
  image: HTMLElement;
  at: number;
}

interface Shown {
  viewer: HTMLElement;
  /** The picture in the chat this viewer was opened from, hidden while its copy flies. */
  origin: HTMLElement | null;
  eventId: string | null;
  /** Where the viewer's picture was last seen, for when the viewer is gone. */
  rect: DOMRect | null;
  background: string;
  dim: number;
  stop: () => void;
}

function inSight(rect: DOMRect): boolean {
  return (
    rect.width > 8 &&
    rect.height > 8 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
}

/** The largest box of `aspect` that fits into `room`. */
function fitted(aspect: number, room: DOMRect): DOMRect {
  const width = Math.min(room.width, room.height * aspect);
  const height = width / aspect;
  return new DOMRect(
    room.left + (room.width - width) / 2,
    room.top + (room.height - height) / 2,
    width,
    height
  );
}

function place(element: HTMLElement, rect: DOMRect, radius: string): void {
  element.removeAttribute('class');
  element.style.cssText =
    `position:fixed;left:${String(rect.left)}px;top:${String(rect.top)}px;` +
    `width:${String(rect.width)}px;height:${String(rect.height)}px;margin:0;max-width:none;` +
    `max-height:none;object-fit:cover;border-radius:${radius};pointer-events:none;` +
    `transform-origin:0 0;will-change:transform;z-index:${LAYER};`;
}

/** Moves `element`, which lies at `to`, there from `from`. */
function fly(element: HTMLElement, from: DOMRect, to: DOMRect, radii: [string, string]): Animation {
  const start = `translate(${String(from.left - to.left)}px, ${String(from.top - to.top)}px) scale(${String(from.width / to.width)}, ${String(from.height / to.height)})`;
  return element.animate(
    [
      { transform: start, borderRadius: radii[0] },
      { transform: 'none', borderRadius: radii[1] },
    ],
    { duration: FLY.durationMs, easing: FLY.easing, fill: 'both' }
  );
}

function viewerImage(viewer: Element): HTMLImageElement | null {
  return viewer.querySelector<HTMLImageElement>('.stage > img, .stage img:not(.lens img)');
}

/**
 * Starts watching. `lastEvent` names the message whose picture the viewer shows, or showed
 * until a moment ago.
 */
export function watchViewer(lastEvent: () => string | null): () => void {
  let tapped: Tapped | null = null;
  let shown: Shown | null = null;

  const remember = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : null;
    const image = target?.closest<HTMLElement>('img, video, canvas');
    if (image && !image.closest('.viewer')) tapped = { image, at: performance.now() };
  };

  const arrive = (viewer: HTMLElement): void => {
    if (!motionOn()) return;
    const fresh = tapped && performance.now() - tapped.at < TAP_FRESH_MS ? tapped.image : null;
    tapped = null;
    const origin = fresh?.isConnected ? fresh : null;
    const styles = getComputedStyle(viewer);
    const watching: (() => void)[] = [];
    const state: Shown = {
      viewer,
      origin,
      eventId: origin?.closest<HTMLElement>('[data-event-id]')?.dataset.eventId ?? null,
      rect: null,
      background: styles.backgroundColor,
      dim: 1,
      stop: () => {
        for (const off of watching) off();
      },
    };
    shown = state;

    // The viewer's picture is measured whenever it may have moved, so that its last place is
    // known once the viewer is gone and can no longer be asked.
    let pending = 0;
    const measure = (): void => {
      pending = 0;
      const image = viewerImage(viewer);
      if (image && image.style.opacity !== '0') {
        const rect = image.getBoundingClientRect();
        if (rect.width > 0) state.rect = rect;
      }
      state.dim = Number(getComputedStyle(viewer).opacity) || 1;
    };
    const soon = (): void => {
      if (!pending) pending = requestAnimationFrame(measure);
    };
    const mutations = new MutationObserver(soon);
    mutations.observe(viewer, {
      attributes: true,
      attributeFilter: ['style', 'src'],
      subtree: true,
    });
    watching.push(
      () => {
        mutations.disconnect();
        cancelAnimationFrame(pending);
      },
      on(viewer, 'load', soon, { capture: true }),
      on(window, 'resize', soon)
    );

    viewer.animate({ opacity: [0, 1] }, { duration: FADE_MS, easing: 'ease-out' });
    if (!origin) return;
    const from = origin.getBoundingClientRect();
    const stage = viewer.querySelector('.stage');
    if (!stage || !inSight(from)) return;

    const copy = origin.cloneNode(false) as HTMLElement;
    const radius = getComputedStyle(origin).borderRadius;
    const to = fitted(from.width / from.height, stage.getBoundingClientRect());
    place(copy, to, '0px');
    document.body.append(copy);
    origin.style.visibility = 'hidden';
    const flight = fly(copy, from, to, [radius, '0px']);

    // The real picture takes over when it has loaded and the copy has arrived.
    let handed = false;
    const hand = (): void => {
      if (handed) return;
      const image = viewerImage(viewer);
      const ready = image !== null && image.style.opacity !== '0' && image.complete;
      if (!viewer.isConnected || (ready && flight.playState === 'finished')) {
        handed = true;
        origin.style.visibility = '';
        // A picture the viewer shows smaller than the room it has: the copy shrinks onto it.
        const real = viewer.isConnected ? image?.getBoundingClientRect() : undefined;
        const off =
          real !== undefined &&
          real.width > 0 &&
          (Math.abs(real.width - to.width) > 2 || Math.abs(real.left - to.left) > 2);
        if (off) {
          copy.animate(
            {
              transform: [
                'none',
                `translate(${String(real.left - to.left)}px, ${String(real.top - to.top)}px) scale(${String(real.width / to.width)}, ${String(real.height / to.height)})`,
              ],
            },
            { duration: 160, easing: 'ease-out', fill: 'both' }
          );
        }
        const out = copy.animate(
          { opacity: [1, 0] },
          { duration: off ? 160 : 120, easing: 'ease-in', fill: 'both' }
        );
        void out.finished.then(
          () => {
            copy.remove();
          },
          () => {
            copy.remove();
          }
        );
        measure();
      }
    };
    void flight.finished.then(hand, hand);
    const ready = new MutationObserver(hand);
    ready.observe(viewer, { attributes: true, attributeFilter: ['style'], subtree: true });
    const giveUp = setTimeout(() => {
      handed = false;
      origin.style.visibility = '';
      copy.remove();
      handed = true;
    }, 8000);
    watching.push(() => {
      ready.disconnect();
      clearTimeout(giveUp);
      if (!handed) {
        handed = true;
        origin.style.visibility = '';
        copy.remove();
      }
    });
  };

  const depart = (viewer: HTMLElement): void => {
    const state = shown?.viewer === viewer ? shown : null;
    shown = null;
    if (!state) return;
    state.stop();
    if (!motionOn()) return;

    const veil = document.createElement('div');
    veil.style.cssText = `position:fixed;inset:0;pointer-events:none;background:${state.background};z-index:${LAYER};`;
    document.body.append(veil);
    const fade = veil.animate(
      { opacity: [state.dim, 0] },
      { duration: FADE_MS, easing: 'ease-out', fill: 'both' }
    );
    const done = (): void => {
      veil.remove();
    };
    void fade.finished.then(done, done);

    const image = viewerImage(viewer);
    if (!image || !state.rect) return;
    const eventId = lastEvent() ?? state.eventId;
    const home =
      (eventId
        ? document.querySelector<HTMLElement>(
            `[data-event-id="${CSS.escape(eventId)}"] :is(img, video, canvas)`
          )
        : null) ?? (state.origin?.isConnected ? state.origin : null);
    const to = home?.getBoundingClientRect();
    const from = state.rect;
    if (!home || !to || !inSight(to)) {
      // Nowhere to go back to: the picture shrinks a little and fades with the rest.
      place(image, from, '0px');
      document.body.append(image);
      const out = image.animate(
        { opacity: [1, 0], scale: [1, 0.92] },
        { duration: FADE_MS, easing: 'ease-out', fill: 'both' }
      );
      const gone = (): void => {
        image.remove();
      };
      void out.finished.then(gone, gone);
      return;
    }
    const radius = getComputedStyle(home).borderRadius;
    place(image, to, radius);
    image.style.transformOrigin = '0 0';
    document.body.append(image);
    home.style.visibility = 'hidden';
    const flight = fly(image, from, to, ['0px', radius]);
    const landed = (): void => {
      home.style.visibility = '';
      image.remove();
    };
    void flight.finished.then(landed, landed);
  };

  const viewerIn = (node: Node): HTMLElement | null => {
    if (!(node instanceof HTMLElement)) return null;
    return node.classList.contains('viewer') ? node : node.querySelector<HTMLElement>('.viewer');
  };
  const body = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        const viewer = viewerIn(node);
        if (viewer) arrive(viewer);
      }
      for (const node of record.removedNodes) {
        const viewer = viewerIn(node);
        if (viewer) depart(viewer);
      }
    }
  });
  body.observe(document.body, { childList: true });
  const offs = [on(document, 'click', remember, { capture: true })];

  return () => {
    body.disconnect();
    for (const off of offs) off();
    shown?.stop();
  };
}
