/**
 * Zobel: what an update brought, once after the first start of a new version
 * (`UpdateNotes.svelte`). It lists what `features.ts` marks as having come since the version this
 * device ran before, with the settings of each right there, as the welcome does for a new device.
 * A device that has not seen the welcome yet gets the welcome instead; finishing it counts as
 * having seen this version.
 */
import { readText } from '#lib/platform/local-json.js';
import {
  settingsCategories,
  settingsTargets,
  type SettingDefinition,
} from '#lib/settings/registry.js';

import { compareVersions, ZOBEL_FEATURES, type ZobelFeature } from '../features.js';
import {
  currentVersion,
  LAST_VERSION_KEY,
  RELEASE,
  rememberVersion,
  welcomeDue,
} from './welcome.svelte.js';

export const updateNotes = $state<{ open: boolean; version: string; features: ZobelFeature[] }>({
  open: false,
  version: '',
  features: [],
});

/**
 * What came after `before` up to `version`. Without a version before (a device that ran Zobel
 * before the notes existed), what came with `version` itself.
 */
export function featuresSince(
  before: string | null,
  version: string,
  features: readonly ZobelFeature[] = ZOBEL_FEATURES
): ZobelFeature[] {
  return features.filter(
    (feature) =>
      compareVersions(feature.since, version) <= 0 &&
      (before === null
        ? compareVersions(feature.since, version) === 0
        : compareVersions(feature.since, before) > 0)
  );
}

/** Opens the notes when this is the first start of a version that brought something. */
export function updateNotesIfDue(
  version: string | null = currentVersion(),
  features: readonly ZobelFeature[] = ZOBEL_FEATURES
): void {
  // Development builds have no version, and the welcome comes first on a new device.
  if (version === null || welcomeDue()) return;
  const before = readText(LAST_VERSION_KEY);
  if (before === version) return;
  const fresh = before !== null && !RELEASE.test(before) ? null : before;
  const brought =
    fresh !== null && compareVersions(version, fresh) <= 0
      ? []
      : featuresSince(fresh, version, features);
  if (brought.length === 0) {
    rememberVersion(version);
    return;
  }
  updateNotes.version = version;
  updateNotes.features = brought;
  updateNotes.open = true;
}

/** Closes the notes for good, until the next update brings something. */
export function finishUpdateNotes(): void {
  updateNotes.open = false;
  rememberVersion(updateNotes.version || currentVersion());
}

/** The setting a feature links to, as the settings page draws it. */
export function settingDefinition(key: string): SettingDefinition | undefined {
  for (const category of settingsCategories) {
    const found = settingsTargets(category).find((target) => target.key === key);
    if (found && 'type' in found) return found as SettingDefinition;
  }
  return undefined;
}
