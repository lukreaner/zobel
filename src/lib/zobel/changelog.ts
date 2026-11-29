/**
 * The changelog the app carries with it (`zobel/changelog.json`), which Settings → About shows.
 * `scripts/zobel/release.mjs` writes it with every release: what Zobel changed, and what came
 * from Sable with the merges since the release before.
 */

export interface ChangeGroup {
  /** "Features", "Fixes" … as in the changelogs; empty for text that stood before any heading. */
  title: string;
  items: string[];
}

/** Sable's changes that a release of Zobel brought along. */
export interface SableChanges {
  /** The release of Sable they belong to, or `null` while Sable has not released them. */
  version: string | null;
  date: string | null;
  groups: ChangeGroup[];
}

export interface Release {
  version: string;
  date: string | null;
  /** The Sable this release is built on: its version and the last commit merged from it. */
  sable: { version: string | null; commit: string | null };
  zobel: ChangeGroup[];
  fromSable: SableChanges[];
}

/** The releases, newest first. Loaded when asked for, so the app does not start with it. */
export async function loadChangelog(): Promise<Release[]> {
  const file = await import('../../../zobel/changelog.json');
  return file.default;
}

const GROUP_LABELS: Record<string, string> = {
  Security: 'zobel.changelogSecurity',
  'Breaking Changes': 'zobel.changelogBreaking',
  Features: 'zobel.changelogFeatures',
  Fixes: 'zobel.changelogFixes',
  Documentation: 'zobel.changelogDocs',
  Notes: 'zobel.changelogNotes',
};

/** The text key for a group's title, or `null` for a title only the changelog knows. */
export function groupLabel(title: string): string | null {
  return GROUP_LABELS[title] ?? null;
}

export function changeCount(groups: readonly ChangeGroup[]): number {
  return groups.reduce((count, group) => count + group.items.length, 0);
}

export interface Inline {
  text: string;
  code: boolean;
}

/**
 * A changelog line as plain text and code: the entries are written in Markdown, of which the app
 * shows `code` as such and takes the marks off links and emphasis.
 */
export function inlineParts(text: string): Inline[] {
  const plain = (part: string): string =>
    part.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1');
  return text
    .split(/(`[^`]+`)/)
    .filter((part) => part !== '')
    .map((part) =>
      part.length > 2 && part.startsWith('`') && part.endsWith('`')
        ? { text: part.slice(1, -1), code: true }
        : { text: plain(part), code: false }
    );
}
