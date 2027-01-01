import { createContext, type Component } from 'svelte';

export interface ActionMenuSurface {
  readonly sheet: boolean;
  /** Zobel: the menu holds an entry of the history while it is open, as a sheet does. */
  readonly held?: boolean;
  close: () => void;
}

const [getSurface, setSurface, hasSurface] = createContext<ActionMenuSurface>();

const anchored: ActionMenuSurface = {
  sheet: false,
  close: () => {},
};

export function setActionMenuSurface(surface: ActionMenuSurface): void {
  setSurface(surface);
}

export function useActionMenuSurface(): ActionMenuSurface {
  return hasSurface() ? getSurface() : anchored;
}

export interface ActionItem {
  label: string;
  icon: Component;
  destructive?: boolean;
  disabled?: boolean;
  visible?: boolean;
  run: () => void;
}
