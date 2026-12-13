export const sensitivities = { strict: 0.275, balanced: 0.245, broad: 0.22 };
export type Options = {
  enabled: boolean;
  sync: boolean;
  automatic: boolean;
  charging: boolean;
  wifi: boolean;
  sensitivity: keyof typeof sensitivities;
};
export function options(raw: string | null): Options {
  let saved: Partial<Options> = {};
  try {
    saved = JSON.parse(raw ?? '{}') ?? {};
  } catch {
    /* Use the defaults. */
  }
  return {
    enabled: saved.enabled === true,
    sync: saved.sync === true,
    automatic: saved.automatic === true,
    charging: saved.charging === true,
    wifi: saved.wifi === true,
    sensitivity:
      saved.sensitivity === 'strict' || saved.sensitivity === 'broad'
        ? saved.sensitivity
        : 'balanced',
  };
}

export function restriction(
  settings: Options,
  network: string | undefined,
  charging: boolean | undefined
) {
  if (settings.wifi && network !== 'wifi') return 'wifi' as const;
  if (settings.charging && charging !== true) return 'charging' as const;
  return null;
}
