import { describe, expect, it } from 'vitest';

import { changeCount, groupLabel, inlineParts, loadChangelog } from './changelog.js';

describe('the changelog the app carries', () => {
  it('lists releases newest first, each with a version', async () => {
    const releases = await loadChangelog();
    expect(releases.length).toBeGreaterThan(0);
    for (const release of releases) {
      expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(Array.isArray(release.zobel)).toBe(true);
      expect(Array.isArray(release.fromSable)).toBe(true);
    }
    const versions = releases.map((release) => release.version.split('.').map(Number));
    const newestFirst = versions.every((version, index) => {
      const next = versions[index + 1];
      if (!next) return true;
      const differs = version.findIndex((part, at) => part !== next[at]);
      return differs >= 0 && (version[differs] ?? 0) > (next[differs] ?? 0);
    });
    expect(newestFirst).toBe(true);
  });

  it('names the usual groups in the reader’s language and leaves others as written', () => {
    expect(groupLabel('Features')).toBe('zobel.changelogFeatures');
    expect(groupLabel('Fixes')).toBe('zobel.changelogFixes');
    expect(groupLabel('Something Sable invents later')).toBeNull();
  });

  it('counts the changes of all groups', () => {
    expect(
      changeCount([
        { title: 'Features', items: ['a', 'b'] },
        { title: 'Fixes', items: ['c'] },
      ])
    ).toBe(3);
  });

  it('shows code as code and takes the marks off links and emphasis', () => {
    expect(inlineParts('Use `/join` or [the menu](https://example.org), **now**.')).toEqual([
      { text: 'Use ', code: false },
      { text: '/join', code: true },
      { text: ' or the menu, now.', code: false },
    ]);
    expect(inlineParts('Nothing special.')).toEqual([{ text: 'Nothing special.', code: false }]);
  });
});
