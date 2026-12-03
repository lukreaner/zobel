/**
 * Zobel: what an update brought, once after the first start of every new version
 * (`UpdateNotes.svelte`): the changelog's entries of the releases since the version this device
 * ran before (`zobel/changelog.json`), and first what `features.ts` marks as having come since,
 * with the settings of each right there, as the welcome does for a new device.
 * A device that has not seen the welcome yet gets the welcome instead; finishing it counts as
 * having seen this version.
 */
import { readText } from '#lib/platform/local-json.js';
import {
  settingsCategories,
  settingsTargets,
  type SettingDefinition,
} from '#lib/settings/registry.js';

import { loadChangelog, type Release } from '../changelog.js';
import { compareVersions, ZOBEL_FEATURES, type ZobelFeature } from '../features.js';
import {
  currentVersion,
  LAST_VERSION_KEY,
  RELEASE,
  rememberVersion,
  welcomeDue,
} from './welcome.svelte.js';

export const updateNotes = $state<{
  open: boolean;
  version: string;
  features: ZobelFeature[];
  /** The changelog's releases since the version before, newest first. */
  releases: Release[];
}>({
  open: false,
  version: '',
  features: [],
  releases: [],
});

/** The releases after `before` up to `version`; without a version before, `version` itself. */
export function releasesSince(
  before: string | null,
  version: string,
  releases: readonly Release[]
): Release[] {
  return releases.filter(
    (release) =>
      RELEASE.test(release.version) &&
      compareVersions(release.version, version) <= 0 &&
      (before === null
        ? compareVersions(release.version, version) === 0
        : compareVersions(release.version, before) > 0)
  );
}

function hasChanges(release: Release): boolean {
  return (
    release.zobel.some((group) => group.items.length > 0) ||
    release.fromSable.some((block) => block.groups.some((group) => group.items.length > 0))
  );
}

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

/** Opens the notes on the first start of every newer version that changed anything. */
export async function updateNotesIfDue(
  version: string | null = currentVersion(),
  features: readonly ZobelFeature[] = ZOBEL_FEATURES,
  changelog: () => Promise<readonly Release[]> = loadChangelog
): Promise<void> {
  // Development builds have no version, and the welcome comes first on a new device.
  if (version === null || welcomeDue()) return;
  const before = readText(LAST_VERSION_KEY);
  if (before === version) return;
  const fresh = before !== null && !RELEASE.test(before) ? null : before;
  if (fresh !== null && compareVersions(version, fresh) <= 0) {
    rememberVersion(version);
    return;
  }
  const brought = featuresSince(fresh, version, features);
  const releases = releasesSince(fresh, version, await changelog().catch(() => [])).filter(
    hasChanges
  );
  if (brought.length === 0 && releases.length === 0) {
    rememberVersion(version);
    return;
  }
  updateNotes.version = version;
  updateNotes.features = brought;
  updateNotes.releases = releases;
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
