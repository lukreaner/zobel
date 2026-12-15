import i18next from 'i18next';
import { clamp } from '#lib/clamp.js';
import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
import { toasts } from '#lib/ui/toasts.svelte.js';
import { liveQuality } from './quality.svelte.js';

// Some mobile browsers require this call directly in the switch's click handler.
export function requestGlassTilt(enabled: boolean): void {
  if (!enabled || typeof DeviceOrientationEvent === 'undefined') return;
  const sensor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<string>;
  };
  if (!sensor.requestPermission) return;
  const denied = () => {
    setPreference('glassTilt', false);
    toasts.error(i18next.t('zobel.liveChats.denied'));
  };
  try {
    void sensor.requestPermission().then((result) => {
      if (result !== 'granted') denied();
    }, denied);
  } catch {
    denied();
  }
}

export function watchGlass(): (() => void) | undefined {
  if (!preferences.glassTilt || preferences.glassLook === 'off' || liveQuality() < 2) return;
  let frame = 0;
  let last = -Infinity;
  let x = 0;
  let y = 0;
  let surfaces: HTMLElement[] = [];
  const move = (horizontal: number, vertical: number) => {
    if (frame || performance.now() - last < 40) return;
    x = Math.round(clamp(horizontal, 0, 1) * 100);
    y = Math.round(clamp(vertical, 0, 1) * 100);
    frame = requestAnimationFrame((now) => {
      last = now;
      frame = 0;
      const previous = surfaces;
      surfaces = [
        ...document.querySelectorAll<HTMLElement>(
          '.timeline:not(.thread-covered) > .room-header, .room-nav-top, .composer, .thread-header'
        ),
      ];
      for (const surface of previous) {
        if (!surfaces.includes(surface)) surface.style.removeProperty('--zobel-reflection');
      }
      const reflection = `radial-gradient(ellipse 32% 95% at ${x}% ${y}%, rgb(255 255 255 / ${liveQuality() === 3 ? '22%' : '14%'}), transparent)`;
      for (const surface of surfaces) {
        surface.style.setProperty('--zobel-reflection', reflection);
      }
    });
  };
  const tilt = (event: DeviceOrientationEvent) => {
    if (event.gamma !== null && event.beta !== null)
      move(0.5 + event.gamma / 75, (event.beta - 15) / 75);
  };
  const point = (event: PointerEvent) => {
    if (event.pointerType === 'mouse')
      move(event.clientX / window.innerWidth, event.clientY / window.innerHeight);
  };
  window.addEventListener('deviceorientation', tilt, { passive: true });
  window.addEventListener('pointermove', point, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('deviceorientation', tilt);
    window.removeEventListener('pointermove', point);
    for (const surface of surfaces) surface.style.removeProperty('--zobel-reflection');
  };
}
