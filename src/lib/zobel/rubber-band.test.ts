import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/settings/preferences.svelte.js', () => ({ preferences: { zobelMotion: true } }));
vi.mock('#lib/ui/motion.js', () => ({ shouldReduceMotion: () => false }));

const { carriedPast, giveWay } = await import('./rubber-band.js');
const { resting, spring, springBack } = await import('./message-physics.js');

describe('a list pulled past its end', () => {
  it('follows the finger, but by less than it moves', () => {
    expect(giveWay(0, 700)).toBe(0);
    expect(giveWay(-20, 700)).toBe(0);
    expect(giveWay(100, 700)).toBeGreaterThan(40);
    expect(giveWay(100, 700)).toBeLessThan(60);
  });

  it('gives way less and less the further it is pulled', () => {
    const first = giveWay(100, 700);
    const second = giveWay(200, 700) - first;
    const third = giveWay(300, 700) - giveWay(200, 700);
    expect(second).toBeLessThan(first);
    expect(third).toBeLessThan(second);
    expect(giveWay(5000, 700)).toBeLessThan(700);
  });
});

describe('a list that glides into its end', () => {
  it('is carried past it against the direction it scrolled in', () => {
    // Toward the start the scroll position falls, and the list runs on down the screen.
    expect(carriedPast(-2000)).toBeGreaterThan(0);
    expect(carriedPast(2000)).toBeLessThan(0);
  });

  it('stops dead when it arrives slowly, and is never carried far', () => {
    expect(carriedPast(-100)).toBe(0);
    expect(carriedPast(-50_000)).toBe(carriedPast(-20_000));
  });

  it('runs out a little and is back within half a second, without swinging past', () => {
    const band = spring(3, 1);
    let lag = { offset: 0, speed: carriedPast(-3000) };
    let furthest = 0;
    let lowest = 0;
    for (let frame = 0; frame < 30; frame += 1) {
      lag = springBack(lag, 1 / 60, band);
      furthest = Math.max(furthest, lag.offset);
      lowest = Math.min(lowest, lag.offset);
    }
    expect(furthest).toBeGreaterThan(15);
    expect(furthest).toBeLessThan(60);
    expect(lowest).toBeGreaterThan(-0.5);
    expect(Math.abs(lag.offset)).toBeLessThan(1);
    for (let frame = 0; frame < 30; frame += 1) lag = springBack(lag, 1 / 60, band);
    expect(resting(lag)).toBe(true);
  });
});
