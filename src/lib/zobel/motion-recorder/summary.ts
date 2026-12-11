/** What "Measure motion" keeps (`recorder.svelte.ts`) and the summary the settings show of it. */

export interface LongFrame {
  /** Milliseconds since the recording started. */
  at: number;
  duration: number;
  blocking: number;
  /** Time from the frame's start until it began to render: its tasks, scripts or not. */
  beforeRender: number | null;
  /** How long the frame's style and layout took. */
  styleAndLayoutMs: number | null;
  /** All scripts the browser names in the frame; only those over 5 ms are named. */
  scriptsMs: number;
  scripts: { what: string; duration: number }[];
}

export interface Recording {
  version: string;
  startedAt: string;
  durationMs: number;
  device: Record<string, unknown>;
  settings: Record<string, unknown>;
  /** Recorded in the background: frames only while something happened, the last minutes. */
  background?: boolean;
  /** In the background, where the kept part starts, in ms since the recording started. */
  windowStartMs?: number;
  /** Milliseconds from one frame to the next. */
  frames: number[];
  /** For each frame, how long the page's own thread worked on it (ms), or -1 if unknown. */
  mainMs?: number[];
  longFrames: LongFrame[];
  /** `[ms since start, what]` for touches, wheels, scrolls, the back gesture and pages. */
  events: [number, string][];
}

export interface Summary {
  frames: number;
  seconds: number;
  /** The interval the display draws at, from the shortest frames. */
  refreshMs: number;
  /** Frames that took longer than one and a half intervals. */
  late: number;
  worst: number[];
  topScripts: { what: string; duration: number }[];
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The long frames, the longest first. */
export function longestFirst(frames: readonly LongFrame[]): LongFrame[] {
  return frames.slice().sort((a, b) => b.duration - a.duration);
}

/** The time `ms` milliseconds ago, as an ISO date. */
export function isoAgo(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

/** A summary for the page: how many frames came late, the worst, and what took the time. */
export function summarize(recording: Recording): Summary {
  const sorted = [...recording.frames].sort((a, b) => a - b);
  const refreshMs = sorted[Math.floor(sorted.length * 0.1)] ?? 16.7;
  const scripts = new Map<string, number>();
  for (const frame of recording.longFrames) {
    for (const script of frame.scripts)
      scripts.set(script.what, (scripts.get(script.what) ?? 0) + script.duration);
  }
  return {
    frames: recording.frames.length,
    seconds: round(recording.durationMs / 1000),
    refreshMs: round(refreshMs),
    late: recording.frames.filter((gap) => gap > refreshMs * 1.5).length,
    worst: sorted.slice(-5).reverse(),
    topScripts: [...scripts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([what, duration]) => ({ what, duration: Math.round(duration) })),
  };
}
