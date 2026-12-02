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
 */
import { isElectron } from '#lib/platform/electron.js';
import { preferences } from '#lib/settings/preferences.svelte.js';

import { runsUnderRosetta } from '../rosetta.js';

import { backGestureEvents } from '../motion/back-gesture.js';
import './recorder.css';
import { isoAgo, longestFirst, type LongFrame, type Recording } from './summary.js';

/** It stops by itself after this many seconds. */
export const LONGEST_S = 30;
/** Long frames kept in full, the longest first. */
const KEPT_LONG_FRAMES = 40;

export const recorder = $state<{ active: boolean; seconds: number; result: Recording | null }>({
  active: false,
  seconds: 0,
  result: null,
});

let stopAll: (() => void) | null = null;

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

/** Starts recording; `stopLabel` gives the pill's text from the seconds so far. */
export function startRecording(stopLabel: (seconds: number) => string): void {
  if (recorder.active) return;
  const started = performance.now();
  const since = (time: number): number => round(time - started);
  const frames: number[] = [];
  const longFrames: LongFrame[] = [];
  const events: [number, string][] = [];
  const cleanups: (() => void)[] = [];

  let frame = 0;
  let last = started;
  let page = '';
  let scrolledThisFrame = false;
  const tick = (now: number): void => {
    frames.push(round(now - last));
    last = now;
    const shown = pageOf(location.pathname);
    if (shown !== page) {
      page = shown;
      events.push([since(now), `page ${shown}`]);
    }
    scrolledThisFrame = false;
    recorder.seconds = Math.floor((now - started) / 1000);
    if (now - started > LONGEST_S * 1000) {
      stopRecording();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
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
      events.push([since(performance.now()), `back ${type}`]);
    };
    backGestureEvents.addEventListener(type, handler);
    cleanups.push(() => {
      backGestureEvents.removeEventListener(type, handler);
    });
  }

  const removePill = pill(
    () => stopLabel(Math.floor((performance.now() - started) / 1000)),
    stopRecording
  );
  cleanups.push(removePill);

  recorder.active = true;
  recorder.seconds = 0;
  stopAll = () => {
    for (const cleanup of cleanups) cleanup();
    const navigatorMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    recorder.result = {
      version: import.meta.env.VITE_APP_VERSION ?? 'dev',
      startedAt: isoAgo(performance.now() - started),
      durationMs: Math.round(performance.now() - started),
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
      },
      frames,
      longFrames: longestFirst(longFrames).slice(0, KEPT_LONG_FRAMES),
      events,
    };
  };
}

export function stopRecording(): void {
  if (!recorder.active) return;
  recorder.active = false;
  stopAll?.();
  stopAll = null;
}
