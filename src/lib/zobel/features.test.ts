import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';

import {
  FEATURE_GROUPS,
  featureLinkPath,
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
    ];
    for (const key of keys) expect(typeof text(bundle, key), key).toBe('string');
  });
});
