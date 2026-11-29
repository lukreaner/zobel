import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * The changelog on Settings → About (`src/lib/zobel/Changelog.svelte`): for each release what
 * Zobel changed and what came from Sable. It shows `zobel/changelog.json`, which the release
 * writes, so the test reads what to expect from that file.
 */
test.use({ storageState: SIGNED_OUT, viewport: { width: 1100, height: 900 } });
test.setTimeout(240_000);

interface Group {
  items: string[];
}

interface Release {
  version: string;
  zobel: Group[];
  fromSable: { version: string | null; groups: Group[] }[];
}

const releases = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../zobel/changelog.json'), 'utf8')
) as Release[];

/** The start of a changelog line as the page shows it: up to its first piece of code or link. */
function start(line: string): string {
  return (line.split(/[`[*\n]/)[0] ?? '').slice(0, 40);
}

test('the About page lists what each release changed, in Zobel and from Sable', async ({
  page,
  freshLogin,
}) => {
  await freshLogin();
  await page.goto('/settings/about');
  const changelog = page.getByRole('region', { name: "What's new" });
  await expect(changelog).toBeVisible({ timeout: COLD_BOOT_TIMEOUT });

  // One entry per release, the newest open.
  const entries = changelog.locator('details');
  await expect(entries).toHaveCount(releases.length);
  const [newest] = releases;
  if (!newest) throw new Error('zobel/changelog.json lists no release');
  const first = entries.first();
  await expect(first).toHaveAttribute('open', '');
  await expect(first.locator('summary')).toContainText(`Zobel ${newest.version}`);
  await expect(first.getByRole('heading', { name: 'New in Zobel' })).toBeVisible();
  await expect(first.getByRole('heading', { name: /^New from Sable/ })).toBeVisible();
  const ownChange = newest.zobel[0]?.items[0];
  if (ownChange) {
    await expect(first.getByText(start(ownChange), { exact: false }).first()).toBeVisible();
  }

  // A release that brought changes from Sable lists them under their own heading.
  const index = releases.findIndex((release) => release.fromSable.length > 0);
  const withSable = releases[index];
  const sableChange = withSable?.fromSable[0]?.groups[0]?.items[0];
  if (!withSable || !sableChange)
    throw new Error('no release in the changelog names Sable changes');
  const entry = entries.nth(index);
  if (index > 0) await entry.locator('summary').click();
  await expect(entry.getByText(start(sableChange), { exact: false }).first()).toBeVisible();
});
