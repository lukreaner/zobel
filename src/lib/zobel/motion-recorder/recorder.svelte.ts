/**
 * Settings → Developer → "Measure motion": records, for a few seconds of use, how the app draws
 * its frames, so that stutter seen on a phone can be looked at in numbers instead of only in a
 * screen recording. What it keeps: when each frame was drawn, the frames that took long and what
 * ran in them (the browser's long-animation-frame entries, with the scripts that took the time),
 * when a finger, a wheel, a scroll or the back gesture came in, and which page was shown. No
 * messages, names or rooms; the page's path is cut to its first part.
 *
 * A pill at the top of the screen shows that it is recording and stops it; it also stops by
 * itself after `LONGEST_S` seconds. The result stays until the app is closed or the next one.
 *
 * It can also always run in the background (`motionRecordAlways`): without a pill or an end,
 * keeping the last `WINDOW_MS`, and measuring frames only while something happens (a finger, a
 * wheel, a scroll, the back gesture, a new page) and a few seconds after. A loop asking for
 * every frame all the time would keep the phone from ever resting, which costs battery; and
 * when nothing moves, there is nothing to measure. A result can be taken from it at any time.
 */
import { isElectron } from '#lib/platform/electron.js';
import { saveBytes, type SaveOutcome } from '#lib/platform/files.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

import { runsUnderRosetta } from '../rosetta.js';

import { backGestureEvents } from '../motion/back-gesture.js';
import './recorder.css';
import { isoAgo, longestFirst, type LongFrame, type Recording } from './summary.js';

/** It stops by itself after this many seconds. */
export const LONGEST_S = 30;
/** Long frames kept in full, the longest first. */
const KEPT_LONG_FRAMES = 40;
/** In the background, what is kept: the last five minutes. */
const WINDOW_MS = 5 * 60 * 1000;
/** In the background, frames are measured for this long after the last thing that happened. */
const AWAKE_MS = 3000;

export const recorder = $state<{
  active: boolean;
  /** Recording in the background, all the time (`motionRecordAlways`). */
  background: boolean;
  seconds: number;
  result: Recording | null;
}>({
  active: false,
  background: false,
  seconds: 0,
  result: null,
});

let stopAll: (() => void) | null = null;
/** What has been recorded so far, without stopping. */
let snapshot: (() => Recording) | null = null;

/** What the browser tells of a script in a long frame; not yet in TypeScript's own types. */
interface ScriptTiming {
  duration: number;
  invoker: string;
  invokerType: string;
  sourceURL: string;
  sourceFunctionName: string;
  sourceCharPosition: number;
}

/** A frame that took long (`long-animation-frame`), as far as this reads it. */
interface LongAnimationFrame {
  startTime: number;
  duration: number;
  blockingDuration: number;
  renderStart: number;
  styleAndLayoutStart: number;
  scripts: ScriptTiming[];
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A script's source cut to what tells where it is, without the server it came from. */
function described(script: ScriptTiming): string {
  const source = script.sourceURL.replace(/^[a-z]+:\/\/[^/]+/, '').replace(/\?.*$/, '');
  const name = script.sourceFunctionName || script.invoker || script.invokerType;
  return `${name} ${source}:${String(script.sourceCharPosition)}`.trim();
}

function pageOf(path: string): string {
  return `/${path.split('/')[1] ?? ''}`;
}

function pill(label: () => string, onStop: () => void): () => void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'zobel-recording-pill';
  const update = (): void => {
    button.textContent = label();
  };
  update();
  button.addEventListener('click', onStop);
  document.body.append(button);
  const timer = setInterval(update, 250);
  return () => {
    clearInterval(timer);
    button.remove();
  };
}

/**
 * Starts recording; `stopLabel` gives the pill's text from the seconds so far, and `onPillStop`
 * stops it from the pill or once its time is up.
 */
export function startRecording(
  stopLabel: (seconds: number) => string,
  onPillStop: () => void = stopRecording
): void {
  record({ stopLabel, onPillStop });
}

/** Starts recording in the background, until `stopRecording`. */
export function startBackgroundRecording(): void {
  record({});
}

function record({
  stopLabel,
  onPillStop = stopRecording,
}: {
  stopLabel?: (seconds: number) => string;
  onPillStop?: () => void;
}): void {
  if (recorder.active) return;
  const background = stopLabel === undefined;
  const started = performance.now();
  const since = (time: number): number => round(time - started);
  /** `[ms since start, ms since the frame before, ms the page's thread worked on it]`. */
  const frames: [number, number, number][] = [];
  const longFrames: LongFrame[] = [];
  const events: [number, string][] = [];
  const cleanups: (() => void)[] = [];

  /** Only the last `WINDOW_MS` stay in the background. */
  const trim = (now: number): void => {
    if (!background) return;
    const oldest = since(now) - WINDOW_MS;
    while (frames.length > 0 && frames[0][0] < oldest) frames.shift();
    while (events.length > 0 && events[0][0] < oldest) events.shift();
    while (longFrames.length > 0 && longFrames[0].at < oldest) longFrames.shift();
  };

  let frame = 0;
  let last = started;
  let page = '';
  let scrolledThisFrame = false;
  let awakeUntil = background ? 0 : Infinity;
  let running = false;
  // How long the page's own thread worked on a frame: from the frame's start until its rendering
  // is done (a message posted in the frame arrives once the browser has laid out and painted it).
  // A frame that comes late while this is short was held up in drawing, not in the page.
  const pending = new MessageChannel();
  let measuring: { frame: [number, number, number]; start: number } | null = null;
  pending.port1.onmessage = () => {
    if (!measuring) return;
    measuring.frame[2] = round(performance.now() - measuring.start);
    measuring = null;
  };
  cleanups.push(() => {
    pending.port1.close();
  });
  const tick = (now: number): void => {
    const entry: [number, number, number] = [since(now), round(now - last), -1];
    frames.push(entry);
    measuring = { frame: entry, start: now };
    pending.port2.postMessage(null);
    last = now;
    const shown = pageOf(location.pathname);
    if (shown !== page) {
      page = shown;
      events.push([since(now), `page ${shown}`]);
    }
    scrolledThisFrame = false;
    recorder.seconds = Math.floor((now - started) / 1000);
    if (!background && now - started > LONGEST_S * 1000) {
      onPillStop();
      return;
    }
    if (now > awakeUntil) {
      // Nothing happens: the measuring rests, and the gap until it wakes is no late frame.
      running = false;
      events.push([since(now), 'rest']);
      trim(now);
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  /** Something happened: frames are measured from the next one on. */
  const wake = (): void => {
    if (!background) return;
    awakeUntil = performance.now() + AWAKE_MS;
    if (running) return;
    running = true;
    frame = requestAnimationFrame((now) => {
      last = now;
      frame = requestAnimationFrame(tick);
    });
  };
  if (background) wake();
  else {
    running = true;
    frame = requestAnimationFrame(tick);
  }
  cleanups.push(() => {
    cancelAnimationFrame(frame);
  });

  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as LongAnimationFrame[]) {
        longFrames.push({
          at: since(entry.startTime),
          duration: round(entry.duration),
          blocking: round(entry.blockingDuration),
          beforeRender: entry.renderStart ? round(entry.renderStart - entry.startTime) : null,
          styleAndLayoutMs: entry.styleAndLayoutStart
            ? round(entry.startTime + entry.duration - entry.styleAndLayoutStart)
            : null,
          scriptsMs: round(entry.scripts.reduce((sum, script) => sum + script.duration, 0)),
          scripts: entry.scripts
            .slice()
            .sort((a, b) => b.duration - a.duration)
            .slice(0, 4)
            .map((script) => ({ what: described(script), duration: round(script.duration) })),
        });
      }
    });
    observer.observe({ type: 'long-animation-frame', buffered: false });
    cleanups.push(() => {
      observer.disconnect();
    });
  }

  const listen = (type: string, what: (event: Event) => string | null): void => {
    const handler = (event: Event): void => {
      wake();
      const text = what(event);
      if (text) events.push([since(event.timeStamp || performance.now()), text]);
    };
    window.addEventListener(type, handler, { capture: true, passive: true });
    cleanups.push(() => {
      window.removeEventListener(type, handler, { capture: true });
    });
  };
  listen('touchstart', (event) =>
    event.isTrusted ? `touch down ${String((event as TouchEvent).touches.length)}` : null
  );
  listen('touchend', (event) => (event.isTrusted ? 'touch up' : null));
  listen('touchcancel', (event) => (event.isTrusted ? 'touch cancelled' : null));
  listen('wheel', () => 'wheel');
  listen('scroll', (event) => {
    if (scrolledThisFrame) return null;
    scrolledThisFrame = true;
    const target = event.target;
    const name = target instanceof Element ? (target.className.split(' ')[0] ?? 'element') : 'page';
    return `scroll ${name}`;
  });
  for (const type of ['start', 'cancel', 'end', 'slide'] as const) {
    const handler = (): void => {
      wake();
      events.push([since(performance.now()), `back ${type}`]);
    };
    backGestureEvents.addEventListener(type, handler);
    cleanups.push(() => {
      backGestureEvents.removeEventListener(type, handler);
    });
  }

  if (stopLabel) {
    const removePill = pill(
      () => stopLabel(Math.floor((performance.now() - started) / 1000)),
      onPillStop
    );
    cleanups.push(removePill);
  } else {
    // A new page and the app coming back to the screen wake it too.
    const shown = (): void => {
      if (document.visibilityState === 'visible') wake();
    };
    document.addEventListener('visibilitychange', shown);
    window.addEventListener('popstate', wake);
    cleanups.push(() => {
      document.removeEventListener('visibilitychange', shown);
      window.removeEventListener('popstate', wake);
    });
  }

  recorder.active = true;
  recorder.background = background;
  recorder.seconds = 0;
  const result = (): Recording => {
    const now = performance.now();
    trim(now);
    const first = background ? (frames[0]?.[0] ?? since(now)) : 0;
    const navigatorMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return {
      version: import.meta.env.VITE_APP_VERSION ?? 'dev',
      startedAt: isoAgo(performance.now() - started),
      durationMs: Math.round(since(now) - first),
      device: {
        userAgent: navigator.userAgent,
        pixelRatio: devicePixelRatio,
        screen: `${String(screen.width)}x${String(screen.height)}`,
        window: `${String(innerWidth)}x${String(innerHeight)}`,
        cores: navigator.hardwareConcurrency,
        memoryGb: navigatorMemory ?? null,
        // The Intel app on Apple silicon runs through Rosetta and is many times slower.
        rosetta: isElectron() ? runsUnderRosetta() : null,
        appRunningMs: Math.round(started),
      },
      settings: {
        look: preferences.chatLook,
        motion: preferences.zobelMotion,
        physics: preferences.messagePhysics,
        keyboardMotion: preferences.keyboardMotion,
        layout: preferences.layout,
        glass: preferences.glassLook,
        nativeAnimations: preferences.scrollSwipe,
      },
      ...(background ? { background: true, windowStartMs: first } : {}),
      frames: frames.map(([, gap]) => gap),
      // Kept in step with `frames`: each frame's work on the page's thread, in ms.
      mainMs: frames.map(([, , work]) => work),
      longFrames: longestFirst(longFrames).slice(0, KEPT_LONG_FRAMES),
      events: [...events],
    };
  };
  snapshot = result;
  stopAll = () => {
    for (const cleanup of cleanups) cleanup();
    recorder.result = result();
  };
}

/** What the recording under way has so far, kept as the result, without stopping it. */
export function takeSnapshot(): Recording | null {
  if (!snapshot || !recorder.active) return recorder.result;
  recorder.result = snapshot();
  return recorder.result;
}

/** A file name for a recording: when it was saved. */
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a moment, not state
export function recordingFileName(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `zobel-bewegung-${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

export function stopRecording(): void {
  if (!recorder.active) return;
  recorder.active = false;
  recorder.background = false;
  stopAll?.();
  stopAll = null;
  snapshot = null;
}

/** Saves a recording as a JSON file, on a phone through the system's dialog. */
export function saveRecording(recording: Recording): Promise<SaveOutcome> {
  const bytes = new TextEncoder().encode(JSON.stringify(recording, null, 1));
  return saveBytes(bytes, recordingFileName(), 'application/json');
}
