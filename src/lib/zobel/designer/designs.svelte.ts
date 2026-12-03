/**
 * The designs made in the editor, kept as Sable's own custom themes: Sable lists them under
 * Appearance → Themes, puts them in its light or dark slot, syncs and exports them like any other.
 */
import {
  customThemes,
  installCustomTheme,
  removeCustomTheme,
  selectCustomTheme,
} from '#lib/settings/custom-themes.svelte.js';
import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
import { saveBytes, type SaveOutcome } from '#lib/platform/files.js';

import { compileDesign, designOfTheme, type Design } from './design.js';

export interface StoredDesign {
  id: string;
  design: Design;
  /** Whether Sable shows it for its kind. */
  active: boolean;
}

export function storedDesigns(): StoredDesign[] {
  return customThemes.themes.flatMap((theme) => {
    const design = designOfTheme(theme.css);
    if (!design) return [];
    return [{ id: theme.id, design, active: customThemes[`${theme.kind}ThemeId`] === theme.id }];
  });
}

/**
 * Saves a design as a theme, new or in place of the one it was opened from, and shows it: its
 * slot is set, and where the app is fixed to the other kind, the app switches to this one.
 */
export function saveDesign(id: string | null, design: Design): string {
  const themeId = id ?? crypto.randomUUID();
  const other = design.kind === 'dark' ? 'light' : 'dark';
  // A design that changed from light to dark must not stay in the light slot.
  if (customThemes[`${other}ThemeId`] === themeId) selectCustomTheme(other, null);
  installCustomTheme({
    id: themeId,
    name: design.name,
    kind: design.kind,
    css: compileDesign(design),
  });
  if (preferences.theme !== 'system' && preferences.theme !== design.kind) {
    setPreference('theme', design.kind);
  }
  return themeId;
}

export function deleteDesign(id: string): void {
  removeCustomTheme(id);
}

/** A file name of the design's name, as Sable's theme import expects it. */
export function designFileName(design: Design): string {
  const base = design.name
    .replace(/[^\p{L}\p{N} _-]+/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return `${base || 'zobel-design'}.sable.css`;
}

export function exportDesign(design: Design): Promise<SaveOutcome> {
  const bytes = new TextEncoder().encode(compileDesign(design));
  return saveBytes(bytes, designFileName(design), 'text/css');
}
