import { preferences } from '#lib/settings/preferences.svelte.js';
import { liveQuality } from './quality.svelte.js';

const watchers = new Map<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

// Share one observer across the window of rendered messages.
export function watchVisible(element: Element, change: (visible: boolean) => void) {
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) watchers.get(entry.target)?.(entry.isIntersecting);
  });
  watchers.set(element, change);
  observer.observe(element);
  return () => {
    watchers.delete(element);
    observer?.unobserve(element);
    if (!watchers.size) {
      observer?.disconnect();
      observer = undefined;
    }
  };
}

function tint(image: HTMLImageElement): string | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const context = canvas.getContext('2d');
  if (!context) return;
  try {
    context.drawImage(image, 0, 0, 4, 4);
    const { data } = context.getImageData(0, 0, 4, 4);
    let red = 0,
      green = 0,
      blue = 0,
      weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      // Favour saturated pixels over white margins and ignore transparent areas.
      const w = data[i + 3] * (32 + Math.max(r, g, b) - Math.min(r, g, b));
      weight += w;
      red += w * r;
      green += w * g;
      blue += w * b;
    }
    if (weight) return [red, green, blue].map((channel) => Math.round(channel / weight)).join(' ');
  } catch {
    // A cross-origin image can be displayed but cannot be sampled.
  }
}

export function imageGlow(element: HTMLElement) {
  if (!preferences.imageGlow || preferences.blurMedia || liveQuality() < 2) return;
  let visible = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let painted: HTMLElement | null = null;
  const clear = () => {
    clearTimeout(timer);
    painted?.style.removeProperty('--zobel-glow');
    painted = null;
  };
  const update = () => {
    clear();
    if (!visible) return;
    timer = setTimeout(() => {
      const image = element.querySelector<HTMLImageElement>('img.media-image-content');
      if (
        !image?.naturalWidth ||
        !image.complete ||
        image.closest('.spoilered, [inert], .thread-covered')
      )
        return;
      const frame = image.closest<HTMLElement>('.image');
      if (!frame) return;
      const rgb = tint(image);
      if (!rgb) return;
      painted = frame;
      const high = liveQuality() === 3;
      frame.style.setProperty(
        '--zobel-glow',
        '0 3px ' + (high ? '24px' : '14px') + ' rgb(' + rgb + ' / ' + (high ? '52%' : '34%') + ')'
      );
    }, 160);
  };
  const stop = watchVisible(element, (state) => {
    visible = state;
    update();
  });
  element.addEventListener('load', update, true);
  return () => {
    stop();
    element.removeEventListener('load', update, true);
    clear();
  };
}
