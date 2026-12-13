import { invoke } from '@tauri-apps/api/core';

import { electronBridge } from './electron';
import { isNativeMobile } from './os';

export type AppIcons = { available: string[]; current: string | null };

export async function loadAppIcons(): Promise<AppIcons | null> {
  try {
    const desktop = electronBridge()?.zobelAppIcons;
    if (desktop) return await desktop();
    if (!isNativeMobile()) return null;
    const [available, current] = await Promise.all([
      invoke<string[]>('plugin:app-icon|get_available_icons'),
      invoke<string | null>('plugin:app-icon|get_current_icon'),
    ]);
    return { available, current };
  } catch {
    return null;
  }
}

export async function setAppIcon(icon: string | null): Promise<void> {
  const desktop = electronBridge()?.zobelAppIcons;
  if (desktop) {
    await desktop(icon);
    return;
  }
  await invoke('plugin:app-icon|set_icon', { request: { icon } });
}
