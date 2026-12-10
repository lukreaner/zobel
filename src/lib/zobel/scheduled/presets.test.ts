import { describe, expect, test } from 'vitest';

import { schedulePresets } from './presets.js';

function local(text: string): number {
  return new Date(text).getTime();
}

function shown(now: string): Record<string, string> {
  return Object.fromEntries(
    schedulePresets(local(now)).map((preset) => {
      const at = new Date(preset.at);
      const pad = (n: number) => String(n).padStart(2, '0');
      return [
        preset.id,
        `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`,
      ];
    })
  );
}

describe('schedule presets, as Beeper offers them', () => {
  test('on a Thursday afternoon', () => {
    // 10 December 2026 is a Thursday.
    expect(shown('2026-12-10T17:48:00')).toEqual({
      hour: '2026-12-10 18:48',
      twoHours: '2026-12-10 19:48',
      evening: '2026-12-10 18:00',
      tomorrow: '2026-12-11 09:00',
      weekend: '2026-12-12 09:00',
      nextWeek: '2026-12-14 09:00',
    });
  });

  test('no evening once it is close or past', () => {
    expect(shown('2026-12-10T17:56:00').evening).toBeUndefined();
    expect(shown('2026-12-10T21:00:00').evening).toBeUndefined();
  });

  test('no weekend once it has begun, and next week is the coming Monday', () => {
    const saturday = shown('2026-12-12T10:00:00');
    expect(saturday.weekend).toBeUndefined();
    expect(saturday.nextWeek).toBe('2026-12-14 09:00');
    expect(shown('2026-12-13T10:00:00').nextWeek).toBe('2026-12-14 09:00');
  });

  test('on a Monday, next week is the Monday after', () => {
    expect(shown('2026-12-14T08:00:00').nextWeek).toBe('2026-12-21 09:00');
  });

  test('on a Friday, the weekend is tomorrow', () => {
    expect(shown('2026-12-11T12:00:00').weekend).toBe('2026-12-12 09:00');
  });
});
