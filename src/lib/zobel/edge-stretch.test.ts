import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/settings/preferences.svelte.js', () => ({ preferences: { zobelMotion: true } }));
vi.mock('#lib/ui/motion.js', () => ({ shouldReduceMotion: () => false }));

const { absorbed, browserStretches, stretchOf } = await import('./edge-stretch.js');
const { spring, springBack } = await import('./message-physics.js');

const WEBVIEW = (version: number): string =>
  `Mozilla/5.0 (Linux; Android 15; SM-S921B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${String(version)}.0.0.0 Mobile Safari/537.36`;

describe('whether the browser stretches a list by itself', () => {
  it('does not in Android’s WebView, whatever its version', () => {
    expect(browserStretches(WEBVIEW(151))).toBe(false);
    expect(browserStretches(WEBVIEW(143))).toBe(false);
  });

  it('does on Apple’s systems, where lists have always bounced', () => {
    expect(
      browserStretches(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
      )
    ).toBe(true);
    expect(
      browserStretches(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
      )
    ).toBe(true);
  });

  it('does not in a desktop browser, whatever its version', () => {
    expect(
      browserStretches(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
      )
    ).toBe(false);
    expect(
      browserStretches(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
      )
    ).toBe(false);
  });
});

describe('a list pulled past its end', () => {
  it('is stretched a little, fast at first and by about three percent at most', () => {
    expect(stretchOf(0)).toBe(0);
    expect(stretchOf(-0.2)).toBe(0);
    expect(stretchOf(0.1)).toBeGreaterThan(0.008);
    expect(stretchOf(0.1) - stretchOf(0)).toBeGreaterThan(stretchOf(0.6) - stretchOf(0.5));
    expect(stretchOf(1)).toBeGreaterThan(0.03);
    expect(stretchOf(1)).toBeLessThan(0.033);
    expect(stretchOf(4)).toBe(stretchOf(1));
  });
});

describe('a list that glides into its end', () => {
  it('pulls on at that end, against the direction it scrolled in', () => {
    // Toward the start the scroll position falls: that end is the one pulled, which is positive.
    expect(absorbed(-2000, 700)).toBeGreaterThan(0);
    expect(absorbed(2000, 700)).toBeLessThan(0);
    expect(absorbed(-100, 700)).toBe(0);
  });

  it('is let go within half a second, without swinging the other way', () => {
    const release = spring(24.657 / (2 * Math.PI), 0.98);
    let lag = { offset: 0, speed: absorbed(-3000, 700) };
    let furthest = 0;
    let lowest = 0;
    for (let frame = 0; frame < 36; frame += 1) {
      lag = springBack(lag, 1 / 60, release);
      furthest = Math.max(furthest, lag.offset);
      lowest = Math.min(lowest, lag.offset);
    }
    // Some hundred pixels of pull, which is a stretch of a few percent.
    expect(furthest).toBeGreaterThan(200);
    expect(furthest).toBeLessThan(800);
    expect(lowest).toBeGreaterThan(-5);
    expect(Math.abs(lag.offset)).toBeLessThan(5);
  });

  it('opens over a few frames even after the fastest flick', () => {
    const release = spring(24.657 / (2 * Math.PI), 0.98);
    // Some 7600 pixels a second, as fast as a phone lets a list glide.
    let lag = { offset: 0, speed: absorbed(7600, 700) };
    const pulled: number[] = [];
    for (let frame = 0; frame < 12; frame += 1) {
      lag = springBack(lag, 1 / 120, release);
      pulled.push(-lag.offset);
    }
    const furthest = Math.max(...pulled);
    // Never the whole height, where the stretch is at its end, and not there in the first frame.
    expect(furthest).toBeLessThan(700 * 0.65);
    expect(pulled[0]).toBeLessThan(furthest * 0.6);
    expect(pulled.indexOf(furthest)).toBeGreaterThanOrEqual(2);
  });
});
