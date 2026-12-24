// Run with: node --test scripts/zobel/*.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import {
  appChangelogEntry,
  bumpFor,
  entriesFromChangelog,
  groupsOf,
  nextVersion,
  parseChange,
  plainText,
  prependChangelog,
  renderSections,
  sableReleasesBetween,
  withoutBullets,
  withRelease,
} from './release.mjs';

const SCRIPT = resolve(import.meta.dirname, 'release.mjs');

const SABLE_CHANGELOG = `# Sable Changelog

## 26.11.2 (2026-11-16)

### Features

* Profile JSON.

### Fixes

* Emoji rows.
* Battery.

## 26.11.1 (2026-11-16)

### Fixes

* Speaking indicator.

## 26.11.0 (2026-11-15)

### Features

* Back button badge.
`;

test('versions start at 0.1.0 and follow the change files', () => {
  assert.equal(nextVersion(undefined, 'auto', []), '0.1.0');
  assert.equal(nextVersion('0.1.0', 'auto', []), '0.1.1');
  assert.equal(nextVersion('0.1.3', 'auto', [{ type: 'patch' }, { type: 'minor' }]), '0.2.0');
  assert.equal(nextVersion('0.2.0', 'auto', [{ type: 'major' }]), '1.0.0');
  assert.equal(nextVersion('1.2.3', 'patch', [{ type: 'major' }]), '1.2.4');
  assert.equal(nextVersion('1.2.3', 'minor', []), '1.3.0');
  assert.equal(bumpFor([{ type: 'feature' }]), 'minor');
  assert.throws(() => nextVersion('1.0.0', 'huge', []), /Unknown bump/);
});

test('change files are read like Sable change sets', () => {
  assert.deepEqual(parseChange('---\ndefault: minor\n---\n\nA new thing.\n'), {
    type: 'minor',
    summary: 'A new thing.',
  });
  assert.equal(parseChange('---\ndefault: fix\n---\n\nFixed sending.').type, 'patch');
  assert.throws(() => parseChange('A new thing.'), /front matter/);
  assert.throws(() => parseChange('---\ndefault: big\n---\n\nX'), /unknown type/);
  assert.throws(() => parseChange('---\ndefault: patch\n---\n\n'), /does not say/);
});

test('changes are grouped in the order of Sable changelog', () => {
  assert.equal(
    renderSections([
      { type: 'patch', summary: 'Fixed.' },
      { type: 'minor', summary: 'New.\nSecond line.' },
      { type: 'security', summary: 'Safer.' },
    ]),
    '### Security\n\n* Safer.\n\n### Features\n\n* New.\n  Second line.\n\n### Fixes\n\n* Fixed.'
  );
});

test("Sable's releases since the last Zobel release are picked", () => {
  const picked = sableReleasesBetween(SABLE_CHANGELOG, '26.11.0', '26.11.2');
  assert.deepEqual(
    picked.map((release) => release.version),
    ['26.11.2', '26.11.1']
  );
  assert.equal(picked[1].body, '### Fixes\n\n* Speaking indicator.');
  assert.deepEqual(sableReleasesBetween(SABLE_CHANGELOG, '26.11.2', '26.11.2'), []);
});

test('bullets already listed as unreleased Sable changes are dropped', () => {
  const body = '### Features\n\n* Profile JSON.\n\n### Fixes\n\n* Emoji rows.\n* Battery.';
  assert.equal(
    withoutBullets(body, new Set(['Profile JSON.', 'Battery.'])),
    '### Fixes\n\n* Emoji rows.'
  );
});

test('plain text notes fit Firebase and point to the full notes', () => {
  const text = plainText('## Zobel\n\n### Fixes\n\n* A [link](https://x) and `code`.');
  assert.equal(text, 'ZOBEL\n\nFixes:\n\n• A link and code.');
  const long = plainText(`* ${'word '.repeat(50)}\n`.repeat(100), {
    limit: 1000,
    fullNotesUrl: 'https://example.org/notes',
  });
  assert.ok(long.length <= 1000);
  assert.ok(long.endsWith('Full notes: https://example.org/notes'));
});

test('the changelog keeps its title and the newest entry first', () => {
  const first = prependChangelog('', '## 0.1.0 (2026-11-18)\n\nA.\n');
  assert.equal(first, '# Zobel Changelog\n\n## 0.1.0 (2026-11-18)\n\nA.\n');
  assert.equal(
    prependChangelog(first, '## 0.2.0 (2026-11-19)\n\nB.\n'),
    '# Zobel Changelog\n\n## 0.2.0 (2026-11-19)\n\nB.\n\n## 0.1.0 (2026-11-18)\n\nA.\n'
  );
});

test('Markdown is read into the groups the app lists', () => {
  assert.deepEqual(
    groupsOf(
      '### Features\n\n* One.\n* Two,\n  on two lines.\n\n### Fixes\n\n- Three.\n\n### Notes\n'
    ),
    [
      { title: 'Features', items: ['One.', 'Two,\non two lines.'] },
      { title: 'Fixes', items: ['Three.'] },
    ]
  );
  // Text outside a list is kept, and what stands before any heading has no title.
  assert.deepEqual(groupsOf('A word first.\n\n#### Features\n\n* One.'), [
    { title: '', items: ['A word first.'] },
    { title: 'Features', items: ['One.'] },
  ]);
});

test('a release is told to the app with what came from Sable', () => {
  const entry = appChangelogEntry({
    version: '0.2.0',
    date: '2026-11-20',
    sableVersion: '26.11.2',
    sableCommit: 'abc123',
    changes: [
      { type: 'patch', summary: 'A fix.' },
      { type: 'minor', summary: 'A feature.' },
    ],
    sableReleases: [
      { version: '26.11.2', date: '2026-11-16', body: '### Fixes\n\n* Battery.' },
      { version: '26.11.1', date: '2026-11-16', body: '' },
    ],
    sablePending: [{ type: 'minor', summary: 'Something unreleased.' }],
  });
  assert.deepEqual(entry, {
    version: '0.2.0',
    date: '2026-11-20',
    sable: { version: '26.11.2', commit: 'abc123' },
    zobel: [
      { title: 'Features', items: ['A feature.'] },
      { title: 'Fixes', items: ['A fix.'] },
    ],
    fromSable: [
      { version: '26.11.2', date: '2026-11-16', groups: [{ title: 'Fixes', items: ['Battery.'] }] },
      {
        version: null,
        date: null,
        groups: [{ title: 'Features', items: ['Something unreleased.'] }],
      },
    ],
  });
});

test('the app changelog starts from the written one and keeps the latest releases', () => {
  const written = entriesFromChangelog(
    '# Zobel Changelog\n\n## 0.2.0 (2026-11-20)\n\n### Fixes\n\n* A fix.\n\nBased on Sable 26.11.2, with the changes of Sable 26.11.1.\n\n## 0.1.0 (2026-11-18)\n\n### Features\n\n* The name.\n\nBased on Sable 26.11.0.\n'
  );
  assert.deepEqual(written, [
    {
      version: '0.2.0',
      date: '2026-11-20',
      sable: { version: '26.11.2', commit: null },
      zobel: [{ title: 'Fixes', items: ['A fix.'] }],
      fromSable: [],
    },
    {
      version: '0.1.0',
      date: '2026-11-18',
      sable: { version: '26.11.0', commit: null },
      zobel: [{ title: 'Features', items: ['The name.'] }],
      fromSable: [],
    },
  ]);
  const next = { version: '0.3.0' };
  assert.deepEqual(
    withRelease(written, next, 2).map((entry) => entry.version),
    ['0.3.0', '0.2.0']
  );
  // Worked out twice, as the workflow does, a release is still listed once.
  assert.deepEqual(
    withRelease(withRelease(written, next), next).map((entry) => entry.version),
    ['0.3.0', '0.2.0', '0.1.0']
  );
});

test('a release in a repository lists Zobel changes and the Sable releases since the last one', () => {
  const repo = mkdtempSync(join(tmpdir(), 'zobel-release-'));
  const out = join(repo, '.out');
  const run = (...args) =>
    execFileSync(args[0], args.slice(1), {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.org',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.org',
        GITHUB_OUTPUT: '',
      },
    });
  const write = (file, text) => {
    mkdirSync(join(repo, file, '..'), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  try {
    run('git', 'init', '-q', '-b', 'main');
    write('package.json', '{ "version": "26.11.0" }\n');
    write('CHANGELOG.md', SABLE_CHANGELOG.replace(/## 26\.11\.2[\s\S]*?(?=## 26\.11\.0)/, ''));
    write('zobel/changes/name.md', '---\ndefault: minor\n---\n\nThe app is called Zobel.\n');
    write('.changeset/pending.md', '---\ndefault: patch\n---\n\nSpeaking indicator.\n');
    run('git', 'add', '-A');
    run('git', 'commit', '-qm', 'start');

    run('node', SCRIPT, 'prepare', '--out', out, '--write');
    assert.equal(JSON.parse(readFileSync(join(out, 'release.json'), 'utf8')).version, '0.1.0');
    assert.ok(!existsSync(join(repo, 'zobel/changes/name.md')));
    assert.match(
      readFileSync(join(repo, 'zobel/CHANGELOG.md'), 'utf8'),
      /## 0\.1\.0 .*\n\n### Features\n\n\* The app is called Zobel\./
    );
    run('git', 'add', '-A');
    run('git', 'commit', '-qm', 'Release Zobel 0.1.0');
    run('git', 'tag', 'zobel-v0.1.0');

    // Sable releases 26.11.1 (with the pending change) and 26.11.2, and Zobel fixes a bug.
    write('package.json', '{ "version": "26.11.2" }\n');
    write('CHANGELOG.md', SABLE_CHANGELOG);
    rmSync(join(repo, '.changeset/pending.md'));
    write('.changeset/next.md', '---\ndefault: minor\n---\n\nSomething unreleased.\n');
    write('zobel/changes/seen.md', '---\ndefault: patch\n---\n\nThe Seen button stays put.\n');
    run('git', 'add', '-A');
    run('git', 'commit', '-qm', 'more');

    run('node', SCRIPT, 'prepare', '--out', out);
    const release = JSON.parse(readFileSync(join(out, 'release.json'), 'utf8'));
    assert.deepEqual(release, {
      version: '0.1.1',
      tag: 'zobel-v0.1.1',
      previousTag: 'zobel-v0.1.0',
      sableVersion: '26.11.2',
      date: release.date,
    });
    const notes = readFileSync(join(out, 'release-notes.md'), 'utf8');
    assert.match(notes, /## Zobel\n\n### Fixes\n\n\* The Seen button stays put\./);
    assert.match(notes, /### Sable 26\.11\.2 \(2026-11-16\)\n\n#### Features\n\n\* Profile JSON\./);
    // 26.11.1 only had the change Zobel 0.1.0 already listed as unreleased.
    assert.doesNotMatch(notes, /Speaking indicator/);
    assert.match(
      notes,
      /### Not yet in a Sable release\n\n#### Features\n\n\* Something unreleased\./
    );
    assert.equal(JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8')).version, '0.1.1');
    // What the app shows: this release with Sable's part, then the one before.
    const shown = JSON.parse(readFileSync(join(out, 'changelog.json'), 'utf8'));
    assert.deepEqual(
      shown.map((entry) => entry.version),
      ['0.1.1', '0.1.0']
    );
    assert.deepEqual(shown[0].zobel, [{ title: 'Fixes', items: ['The Seen button stays put.'] }]);
    assert.deepEqual(shown[0].fromSable, [
      {
        version: '26.11.2',
        date: '2026-11-16',
        groups: [
          { title: 'Features', items: ['Profile JSON.'] },
          { title: 'Fixes', items: ['Emoji rows.', 'Battery.'] },
        ],
      },
      {
        version: null,
        date: null,
        groups: [{ title: 'Features', items: ['Something unreleased.'] }],
      },
    ]);
    assert.deepEqual(shown[1].zobel, [{ title: 'Features', items: ['The app is called Zobel.'] }]);
    // Without --write nothing in the tree changes.
    assert.ok(existsSync(join(repo, 'zobel/changes/seen.md')));
    assert.deepEqual(
      JSON.parse(readFileSync(join(repo, 'zobel/changelog.json'), 'utf8')).map(
        (entry) => entry.version
      ),
      ['0.1.0']
    );
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
