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

// Use the already decoded placeholder as the picture enters the timeline.
// A late thumbnail or original must not change its colour again. Images
// without a BlurHash need one small sample when they first paint.
export function glowColor(
  pixels: Uint8ClampedArray | null,
  image?: HTMLImageElement | HTMLCanvasElement
): string | undefined {
  if (pixels) return tint(pixels);
  if (!image || (image instanceof HTMLImageElement && (!image.complete || !image.naturalWidth)))
    return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  try {
    context.drawImage(image, 0, 0, 4, 4);
    return tint(context.getImageData(0, 0, 4, 4).data);
  } catch {
    // A cross-origin image can be displayed but cannot be sampled.
  }
}

function tint(data: Uint8ClampedArray): string | undefined {
  let red = 0,
    green = 0,
    blue = 0,
    weight = 0;
  // Bound the work even for very tall placeholders. Give vivid colours
  // more weight than white margins, and skip transparent pixels.
  const stride = 4 * Math.max(1, Math.ceil(data.length / (4 * 64)));
  for (let i = 0; i < data.length; i += stride) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const w = data[i + 3] * (32 + Math.max(r, g, b) - Math.min(r, g, b));
    weight += w;
    red += w * r;
    green += w * g;
    blue += w * b;
  }
  if (weight) return [red, green, blue].map((channel) => Math.round(channel / weight)).join(' ');
}
