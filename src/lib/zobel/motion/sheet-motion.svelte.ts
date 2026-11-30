import { motionOn } from './on.js';
import { rubberBand, springPlan, SPRINGS, type Plan } from './spring.js';

/** How far a sheet gives when it is pulled up past its place. A strip below it covers that much. */
const PULL_UP_RANGE = 28;

function planStyle(plan: Plan): string {
  return `--zobel-sheet-ms: ${String(plan.durationMs)}ms; --zobel-sheet-ease: ${plan.easing};`;
}

/**
 * What Zobel adds to Sable's `BottomSheet.svelte`: a sheet let go of carries on at the finger's
 * speed, gives a little when pulled up, and the page behind brightens and darkens with it instead
 * of afterwards. Sable still decides where the sheet ends up. Everything here does nothing while
 * `motionOn()` is false.
 */
export class SheetMotion {
  /** Belongs at the end of the sheet's inline style: how its next move runs. */
  style = $state('');
  readonly #sheet: () => Element | null;
  #scrim: Animation | undefined;
  #scrubbing = false;

  constructor(sheet: () => Element | null) {
    this.#sheet = sheet;
  }

  /** The sheet's offset for a finger `delta` pixels below where it took hold. */
  follow(delta: number, grows: boolean): number {
    if (delta >= 0 || grows || !motionOn()) return Math.max(0, delta);
    return -rubberBand(-delta, PULL_UP_RANGE);
  }

  /** A finger holds the sheet `offset` pixels below its place. */
  dragged(offset: number, height: number): void {
    if (!motionOn()) return;
    const scrim = this.#scrimElement();
    if (!scrim) return;
    if (!this.#scrubbing) {
      this.#scrim?.cancel();
      this.#scrim = scrim.animate({ opacity: [1, 0] }, { duration: 1000, fill: 'both' });
      this.#scrim.pause();
      this.#scrubbing = true;
    }
    if (this.#scrim) this.#scrim.currentTime = Math.min(Math.max(offset / height, 0), 1) * 1000;
  }

  /** The finger let go `offset` pixels below the sheet's place, moving down at `velocity`, and the sheet stays. */
  settle(offset: number, velocity: number): void {
    if (!motionOn()) return;
    const plan = springPlan(SPRINGS.surface, offset, offset > 0 ? -velocity : velocity);
    this.style = planStyle(plan);
    this.#scrimTo(1, plan);
  }

  /**
   * The same, and the sheet goes: the time in milliseconds until it is out of sight, or nothing
   * while Zobel's motion is off.
   */
  leave(offset: number, height: number, velocity: number): number | undefined {
    if (!motionOn()) return undefined;
    const plan = springPlan(SPRINGS.surface, Math.max(height - offset, 1), velocity);
    this.style = planStyle(plan);
    this.#scrimTo(0, plan);
    return plan.arrivedMs;
  }

  /** The sheet opens afresh. */
  reset(): void {
    this.style = '';
    this.#scrim?.cancel();
    this.#scrim = undefined;
    this.#scrubbing = false;
  }

  #scrimElement(): Element | null {
    const scrim = this.#sheet()?.previousElementSibling;
    return scrim?.classList.contains('dialog-backdrop') ? scrim : null;
  }

  #scrimTo(opacity: 0 | 1, plan: Plan): void {
    const scrim = this.#scrimElement();
    this.#scrubbing = false;
    if (!scrim || typeof scrim.animate !== 'function') return;
    const from = getComputedStyle(scrim).opacity;
    this.#scrim?.cancel();
    if (plan.durationMs === 0 || Number(from) === opacity) {
      this.#scrim =
        opacity === 0 ? scrim.animate({ opacity: [0, 0] }, { fill: 'both' }) : undefined;
      return;
    }
    const fade = scrim.animate(
      { opacity: [from, String(opacity)] },
      { duration: plan.arrivedMs, easing: 'ease-out', fill: 'both' }
    );
    this.#scrim = fade;
    // Back at full strength the stylesheet's own value is the same, and takes over again.
    if (opacity === 1) {
      void fade.finished.then(
        () => {
          if (this.#scrim === fade) this.reset();
        },
        () => {}
      );
    }
  }
}
