#!/usr/bin/env node
// Checks, before an app is built, that what it will show after the update is complete: the
// app's changelog (zobel/changelog.json) starts with the release being built, which lists
// Zobel's changes. The note after an update (src/lib/zobel/welcome/update-notes.svelte.ts)
// shows that release's entries, so a build without them would show nothing or too little.
//   node scripts/zobel/check-update-notes.mjs <version> [zobel/changelog.json]
import { readFileSync } from 'node:fs';

const [version, file = 'zobel/changelog.json'] = process.argv.slice(2);
if (!version) {
  console.error('usage: check-update-notes.mjs <version> [changelog.json]');
  process.exit(2);
}
const releases = JSON.parse(readFileSync(file, 'utf8'));
const newest = Array.isArray(releases) ? releases[0] : undefined;
if (newest?.version !== version) {
  console.error(
    `::error::${file} starts with ${String(newest?.version)}, not ${version}: the app would not show what this release brings.`
  );
  process.exit(1);
}
const items = (newest.zobel ?? []).reduce((sum, group) => sum + (group.items?.length ?? 0), 0);
console.log(`${file}: ${version} with ${String(items)} of Zobel's changes`);
