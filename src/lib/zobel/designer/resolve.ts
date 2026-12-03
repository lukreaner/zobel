/**
 * What a variable is right now on the page, for the design editor's controls: a colour input
 * needs `#rrggbb` and a slider a number, while the page may hold `color-mix(…)` or `calc(…)`.
 */

let context: CanvasRenderingContext2D | null | undefined;
let probe: HTMLElement | null = null;

const hex = (value: number): string => value.toString(16).padStart(2, '0');

/** Any CSS colour as `#rrggbb` (without its transparency), or null if it is none. */
export function colorToHex(value: string): string | null {
  if (typeof document === 'undefined' || value.trim() === '') return null;
  context ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  // A colour the canvas cannot read leaves the one before; two different ones before tell.
  context.fillStyle = '#010203';
  context.fillStyle = value;
  const first = context.fillStyle;
  context.fillStyle = '#040506';
  context.fillStyle = value;
  if (first !== context.fillStyle) return null;
  context.clearRect(0, 0, 1, 1);
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * The value of a variable on the page (or in the element `from`, such as the editor's picture),
 * as written there (with `var()` already resolved).
 */
export function variable(token: string, from?: Element | null): string {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(from ?? document.documentElement)
    .getPropertyValue(`--${token}`)
    .trim();
}

/** A length variable in pixels, however it is written, on the page or in the element `from`. */
export function variablePx(token: string, from?: Element | null): number {
  if (typeof document === 'undefined') return 0;
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:0;';
  }
  const parent = from ?? document.body;
  if (probe.parentElement !== parent) parent.append(probe);
  probe.style.width = `var(--${token})`;
  return probe.getBoundingClientRect().width;
}
