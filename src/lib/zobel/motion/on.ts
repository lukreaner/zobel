/**
 * Whether Zobel's motion runs right now: the setting is on (Appearance → Motion, which
 * `trackMotion()` writes onto the page) and nobody asked for less motion. Where this is false,
 * Sable's components keep their own behaviour.
 */
export function motionOn(): boolean {
  if (typeof document === 'undefined') return false;
  const { zobelMotion, reducedMotion } = document.documentElement.dataset;
  if (zobelMotion !== 'on' || reducedMotion === 'on') return false;
  return (
    typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
