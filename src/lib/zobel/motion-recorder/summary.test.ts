import { expect, test } from 'vitest';

import { longestFirst, summarize, type Recording } from './summary';

function recording(frames: number[], longFrames: Recording['longFrames'] = []): Recording {
  return {
    version: '0.16.0',
    startedAt: '2026-12-01T00:00:00.000Z',
    durationMs: frames.reduce((sum, gap) => sum + gap, 0),
    device: {},
    settings: {},
    frames,
    longFrames,
    events: [],
  };
}

test('frames are late when they take half again as long as the display draws', () => {
  const frames = [...Array.from({ length: 90 }, () => 8.3), 16.7, 33.3, 100];
  const summary = summarize(recording(frames));

  expect(summary.refreshMs).toBe(8.3);
  expect(summary.late).toBe(3);
  expect(summary.worst.slice(0, 3)).toEqual([100, 33.3, 16.7]);
});

test('the scripts that took the most time in long frames come first, added up', () => {
  const frame = (duration: number, scripts: { what: string; duration: number }[]) => ({
    at: 0,
    duration,
    blocking: 0,
    beforeRender: null,
    styleAndLayoutMs: null,
    scriptsMs: 0,
    scripts,
  });
  const summary = summarize(
    recording(
      [16.7],
      [
        frame(80, [{ what: 'write drawer-motion.ts', duration: 40 }]),
        frame(70, [
          { what: 'write drawer-motion.ts', duration: 30 },
          { what: 'step message-physics.ts', duration: 50 },
        ]),
      ]
    )
  );

  expect(summary.topScripts).toEqual([
    { what: 'write drawer-motion.ts', duration: 70 },
    { what: 'step message-physics.ts', duration: 50 },
  ]);
  expect(longestFirst([frame(10, []), frame(30, [])]).map((entry) => entry.duration)).toEqual([
    30, 10,
  ]);
});
