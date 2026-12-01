#!/usr/bin/env node
// Merges electron-builder update feeds of one version into one, the way Sable merges its two
// macOS feeds (electron/merge-mac-manifests.mjs), but without installed packages, since the
// release workflow runs it where nothing is installed:
//
//   node scripts/zobel/merge-update-feeds.mjs latest.yml latest-win-x64.yml latest-win-arm64.yml
//
// Windows has one feed (latest.yml) for every architecture: electron-updater picks the file
// whose name has the machine's architecture in it (zobel-<version>-x64.exe or -arm64.exe).
// The first feed's own fields stay; the others add their files.
import { readFileSync, writeFileSync } from 'node:fs';

/** The `files:` list of a feed, as its lines, and the feed's version. */
function parse(feed, name) {
  const lines = feed.replace(/\r\n/g, '\n').trimEnd().split('\n');
  const version = /^version: (\S+)$/m.exec(feed)?.[1];
  if (!version) throw new Error(`${name} has no version`);
  const start = lines.indexOf('files:');
  if (start < 0) throw new Error(`${name} has no files`);
  let end = start + 1;
  while (end < lines.length && lines[end].startsWith('  ')) end += 1;
  if (end === start + 1) throw new Error(`${name} lists no files`);
  return { lines, version, start, end };
}

/** One feed listing the files of all, given as [name, text] pairs. */
export function mergeUpdateFeeds(feeds) {
  if (feeds.length < 2) throw new Error('Pass at least two feeds to merge');
  const [first, ...others] = feeds.map(([name, text]) => ({ name, ...parse(text, name) }));
  const urls = new Set();
  const entries = (feed) => {
    const list = feed.lines.slice(feed.start + 1, feed.end);
    const result = [];
    for (const line of list) {
      if (line.startsWith('  - ')) result.push([line]);
      else result.at(-1)?.push(line);
    }
    return result;
  };
  const files = [];
  for (const feed of [first, ...others]) {
    if (feed.version !== first.version) {
      throw new Error(`${feed.name} is for ${feed.version}, not ${first.version}`);
    }
    for (const entry of entries(feed)) {
      const url = /^ {2}- url: (.+)$/.exec(entry[0])?.[1];
      if (!url) throw new Error(`${feed.name} has a file without a url`);
      if (urls.has(url)) continue;
      urls.add(url);
      files.push(...entry);
    }
  }
  const lines = [...first.lines];
  lines.splice(first.start + 1, first.end - first.start - 1, ...files);
  return `${lines.join('\n')}\n`;
}

if (import.meta.main) {
  const [target, ...sources] = process.argv.slice(2);
  if (!target || sources.length < 2) {
    throw new Error('Usage: merge-update-feeds.mjs <target.yml> <feed.yml> <feed.yml>...');
  }
  writeFileSync(
    target,
    mergeUpdateFeeds(sources.map((path) => [path, readFileSync(path, 'utf8')]))
  );
}
