import { preferences } from '#lib/settings/preferences.svelte.js';
import { shouldReduceMotion } from '#lib/ui/motion.js';

export type Level = 1 | 2 | 3;
export type Quality = Level | 0;

/** Assess active frame time in short windows. A single hitch does not change tiers.
 * Recovery is deliberately slower to avoid switching back and forth during flings. */
export class FrameBudget {
  level: Level;
  #samples = 0;
  #late = 0;
  #smooth = 0;
  constructor(initial: Level = 2) {
    this.level = initial;
  }

  sample(ms: number): Level {
    if (ms <= 0 || !Number.isFinite(ms)) return this.level;
    if (ms > 24) this.#late++;
    if (++this.#samples < 24) return this.level;
    this.#smooth = this.#late <= 1 ? this.#smooth + 1 : 0;
    if (this.#late >= 5) this.level = this.level === 3 ? 2 : 1;
    else if (this.#smooth >= 6) {
      this.level = this.level === 1 ? 2 : 3;
      this.#smooth = 0;
    }
    this.#samples = this.#late = 0;
    return this.level;
  }
}

let adaptive = $state<Level>(2);
let hidden = $state(false);

export function liveQuality(): Quality {
  if (!preferences.zobelMotion || hidden || shouldReduceMotion()) return 0;
  switch (preferences.liveChatQuality) {
    case 'eco':
      return 1;
    case 'standard':
      return 2;
    case 'high':
      return 3;
    case 'auto':
      return adaptive;
    default:
      return 0;
  }
}

/** Only collect frame times while a feed is moving. Multiple feeds share one sampler. */
export function watchFrameBudget(): () => void {
  hidden = document.hidden;
  const cores = navigator.hardwareConcurrency;
  const budget = new FrameBudget(cores && cores <= 4 ? 1 : 2);
  adaptive = budget.level;
  let frame = 0;
  let last = 0;
  let until = 0;
  const tick = (now: number) => {
    frame = 0;
    if (hidden || now > until) return;
    if (last) adaptive = budget.sample(now - last);
    last = now;
    frame = requestAnimationFrame(tick);
  };
  const scroll = (event: Event) => {
    if (
      hidden ||
      preferences.liveChatQuality !== 'auto' ||
      !preferences.zobelMotion ||
      !(event.target instanceof HTMLElement) ||
      event.target.getAttribute('role') !== 'feed' ||
      shouldReduceMotion()
    )
      return;
    until = performance.now() + 180;
    if (!frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  };
  const visibility = () => {
    hidden = document.hidden;
    if (hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  document.addEventListener('scroll', scroll, { capture: true, passive: true });
  document.addEventListener('visibilitychange', visibility);
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('scroll', scroll, true);
    document.removeEventListener('visibilitychange', visibility);
    hidden = false;
  };
}
