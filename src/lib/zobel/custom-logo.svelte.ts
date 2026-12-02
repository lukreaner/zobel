/**
 * Zobel: a picture of one's own in place of Zobel's logo inside the app (`SableBrandMark.svelte`:
 * the sign-in screen, the home page and Settings → About). Only inside the app: the icon a phone's
 * launcher or a computer's start menu shows is built into the app and cannot be swapped for an
 * upload. The picture is cut to a square, scaled down and kept on this device.
 */
import { readText, removeLocalValue, writeText } from '#lib/platform/local-json.js';

export const CUSTOM_LOGO_KEY = 'zobel.customLogo';

/** The size the picture is kept at, enough for the largest place it shows (4rem on a 3× screen). */
export const LOGO_SIZE = 256;

function stored(): string | null {
  const value = readText(CUSTOM_LOGO_KEY);
  return value?.startsWith('data:image/') ? value : null;
}

export const customLogo = $state<{ url: string | null }>({ url: stored() });

/** Where a picture of `width` × `height` is cut to the middle square. */
export function squareCrop(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      reject(new Error('not a picture'));
    };
    image.src = url;
  }).finally(() => {
    URL.revokeObjectURL(url);
  });
}

/** Cuts `file` to a square, scales it to `LOGO_SIZE` and keeps it as the logo. */
export async function setCustomLogo(file: Blob): Promise<void> {
  if (!file.type.startsWith('image/')) throw new Error('not a picture');
  const image = await loadImage(file);
  const width = image.naturalWidth || LOGO_SIZE;
  const height = image.naturalHeight || LOGO_SIZE;
  const crop = squareCrop(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = LOGO_SIZE;
  canvas.height = LOGO_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, LOGO_SIZE, LOGO_SIZE);
  const url = canvas.toDataURL('image/png');
  writeText(CUSTOM_LOGO_KEY, url);
  customLogo.url = url;
}

/** Back to Zobel's logo. */
export function clearCustomLogo(): void {
  removeLocalValue(CUSTOM_LOGO_KEY);
  customLogo.url = null;
}
