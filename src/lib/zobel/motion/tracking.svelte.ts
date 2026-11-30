/**
 * Whether Zobel's motion has been started on this page: `trackMotion()` says so once the
 * signed-in app is up. A component of Sable's that is shown on its own, as in its tests, then
 * keeps Sable's behaviour whatever the setting says.
 */
let started = $state(false);

export const motionTracking = {
  get started(): boolean {
    return started;
  },
  start(): void {
    started = true;
  },
};
