import { describe, expect, it } from 'vitest';

import { placeFocus, type FocusInput } from './message-focus.js';

const base: FocusInput = {
  message: { left: 60, top: 300, width: 200, height: 48 },
  own: false,
  rtl: false,
  viewport: { width: 412, height: 915 },
  safeTop: 24,
  safeBottom: 24,
  menu: { width: 216, height: 300 },
  strip: { width: 300, height: 52 },
};

describe('placeFocus', () => {
  it('leaves a message with room around it where it is', () => {
    const place = placeFocus(base);
    expect(place.shift).toBe(0);
    expect(place.right).toBe(false);
    expect(place.strip).toEqual({ left: 60, top: 300 - 60 });
    expect(place.menu).toEqual({ left: 60, top: 356, maxHeight: 300 });
    expect(place.hole).toEqual(base.message);
  });

  it('moves the newest message up to make room for the menu', () => {
    const place = placeFocus({ ...base, message: { ...base.message, top: 780 } });
    expect(place.shift).toBeLessThan(0);
    const bottom = 780 + 48 + place.shift;
    expect(place.menu.top).toBe(bottom + 8);
    expect(place.menu.top + place.menu.maxHeight).toBeCloseTo(915 - 24 - 12, 6);
  });

  it('moves a message at the top down below its reactions', () => {
    const place = placeFocus({ ...base, message: { ...base.message, top: 30 } });
    expect(30 + place.shift).toBe(24 + 12 + 52 + 8);
    expect(place.strip.top).toBe(24 + 12);
  });

  it('hangs the parts of an own message on its right edge, inside the screen', () => {
    const place = placeFocus({
      ...base,
      own: true,
      message: { left: 180, top: 300, width: 220, height: 48 },
    });
    expect(place.right).toBe(true);
    expect(place.menu.left).toBe(180 + 220 - 216);
    expect(place.strip.left).toBe(412 - 12 - 300);
  });

  it('puts own messages on the left where the script runs from the right', () => {
    expect(placeFocus({ ...base, own: true, rtl: true }).right).toBe(false);
    expect(placeFocus({ ...base, own: false, rtl: true }).right).toBe(true);
  });

  it('lets a long menu scroll and a tall message keep its end above it', () => {
    const place = placeFocus({
      ...base,
      menu: { width: 216, height: 900 },
      message: { left: 60, top: 100, width: 300, height: 700 },
    });
    expect(place.menu.maxHeight).toBeLessThan(500);
    expect(place.menu.top + place.menu.maxHeight).toBeCloseTo(915 - 24 - 12, 6);
    expect(100 + 700 + place.shift + 8).toBe(place.menu.top);
    expect(place.strip.top).toBe(36);
  });

  it('works without reactions', () => {
    const place = placeFocus({
      ...base,
      strip: { width: 0, height: 0 },
      message: { ...base.message, top: 40 },
    });
    expect(place.shift).toBe(0);
  });

  it('puts the reactions by the finger, pressed low on a tall message', () => {
    const message = { left: 60, top: 100, width: 300, height: 300 };
    const above = placeFocus({ ...base, message });
    const pressed = placeFocus({ ...base, message, press: { x: 300, y: 350 } });
    expect(pressed.shift).toBe(above.shift);
    // Above the finger, with room for it, and centred on it as far as the screen lets it be.
    expect(pressed.strip.top).toBe(350 + pressed.shift - 36 - base.strip.height);
    expect(pressed.strip.top).toBeGreaterThan(above.strip.top);
    expect(pressed.strip.left).toBe(
      Math.min(300 - base.strip.width / 2, 412 - 12 - base.strip.width)
    );
  });

  it('keeps the reactions above the message when it was pressed near its top', () => {
    const place = placeFocus({ ...base, press: { x: 100, y: base.message.top + 5 } });
    expect(place.strip.top).toBe(placeFocus(base).strip.top);
  });
});
