import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';

import { readFileSync } from 'node:fs';

import {
  compareVersions,
  FEATURE_GROUPS,
  featureLinkPath,
  newestFeatureRelease,
  resolveFeatureLink,
  ZOBEL_FEATURES,
  type FeatureLink,
} from './features.js';
import { findStandaloneSection } from '#lib/features/settings/sections.js';

function text(bundle: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    if (typeof node !== 'object' || node === null) return undefined;
    return (node as Record<string, unknown>)[part];
  }, bundle);
}

const links: FeatureLink[] = ZOBEL_FEATURES.flatMap((feature) => feature.links);

describe('New in Zobel', () => {
  it.each(links.map((link) => [JSON.stringify(link), link] as const))(
    'still finds where %s leads',
    (_, link) => {
      const resolved = resolveFeatureLink(link);
      expect(resolved).toBeDefined();
      if ('page' in link) expect(findStandaloneSection(link.page)).toBeDefined();
    }
  );

  it('links to a single setting with the anchor the settings scroll to', () => {
    expect(resolveFeatureLink({ setting: 'manualReadReceipts' })).toEqual({
      section: 'privacy',
      focus: 'manual-read-receipts',
      name: 'zobel.manualReadReceipts',
    });
    expect(featureLinkPath({ section: 'appearance', focus: 'chat-look', name: '' })).toBe(
      'settings/appearance?focus=chat-look'
    );
    expect(featureLinkPath({ section: 'ai', name: '' })).toBe('settings/ai');
  });

  it('leaves out a setting this device does not offer', () => {
    // The app icon is only offered in the Android and iOS apps.
    expect(resolveFeatureLink({ setting: 'app-icon' }, { oauth: false, qrGrant: false })).toBe(
      undefined
    );
    expect(resolveFeatureLink({ setting: 'no-such-setting' })).toBe(undefined);
  });

  it('puts every feature in a group and names it once', () => {
    const ids = ZOBEL_FEATURES.map((feature) => feature.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const feature of ZOBEL_FEATURES) expect(FEATURE_GROUPS).toContain(feature.group);
  });

  it.each([
    ['en', en],
    ['de', de],
  ])('has every text in %s', (_, bundle) => {
    const keys = [
      ...ZOBEL_FEATURES.flatMap((feature) => [
        `zobel.features.${feature.id}`,
        `zobel.features.${feature.id}Hint`,
      ]),
      ...FEATURE_GROUPS.map((group) => `zobel.features.groups.${group}`),
      'zobel.features.new',
    ];
    for (const key of keys) expect(typeof text(bundle, key), key).toBe('string');
  });

  it('knows the release each feature came with', () => {
    // Every release so far, from the changelog in the repository.
    const markdown = readFileSync(new URL('../../../zobel/CHANGELOG.md', import.meta.url), 'utf8');
    const versions = [...markdown.matchAll(/^## (\d+\.\d+\.\d+)/gm)].map((match) => match[1]);
    const released = new Set(versions);
    const newestRelease = versions[0] ?? '0.0.0';
    for (const feature of ZOBEL_FEATURES) {
      expect(feature.since, feature.id).toMatch(/^\d+\.\d+\.\d+$/);
      // A release that is out, or the next one, which is not in the changelog yet.
      if (compareVersions(feature.since, newestRelease) <= 0) {
        expect(released.has(feature.since), feature.id).toBe(true);
      }
    }
  });

  it('marks what came with the newest release that brought features', () => {
    const feature = (id: string, since: string) => ({ ...ZOBEL_FEATURES[0], id, since });
    expect(compareVersions('0.18.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('0.18.0', '0.18.0')).toBe(0);
    expect(newestFeatureRelease([feature('a', '0.9.0'), feature('b', '0.18.0')])).toBe('0.18.0');
  });
});
