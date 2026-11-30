#!/usr/bin/env node
// Builds the Linux desktop app as Zobel: Sable's Electron package with Zobel's name, icon and
// identity (zobel/desktop/electron-builder.yml), as an AppImage that updates itself from the
// latest GitHub release:
//
//   pnpm build                                        # the web app, into dist
//   node scripts/zobel/desktop-build.mjs --version 1.2.0
//
// Needs what Sable's Electron build needs: Rust, libclang and libpipewire's headers. Writes
// electron/release/zobel-<version>-x86_64.AppImage and latest-linux.yml, the feed the installed
// app reads (electron/src/updater.ts). The release workflow attaches both to the release.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export const IDENTIFIER = 'io.github.lukreaner.zobel';
export const TRAY_ICON = '../zobel/desktop/icon.png';

const root = resolve(import.meta.dirname, '../..');
const electron = join(root, 'electron');
const zobelConfig = join(root, 'zobel/desktop/electron-builder.yml');

/** Sable's extra resources with Zobel's icon in the tray. */
export function zobelExtraResources(sableConfig) {
  const resources = sableConfig.extraResources ?? [];
  let tray = 0;
  const swapped = resources.map((resource) => {
    if (resource?.to !== 'sable-tray.png') return resource;
    tray += 1;
    return { ...resource, from: TRAY_ICON };
  });
  if (tray !== 1) {
    throw new Error(
      `Expected one "sable-tray.png" in electron/electron-builder.yml, found ${tray}: Sable changed how it ships the tray icon.`
    );
  }
  return swapped;
}

async function main() {
  const { values } = parseArgs({ options: { version: { type: 'string' } } });
  const version = values.version;
  if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('Pass the version to build, e.g. --version 1.2.0');
  }
  if (!existsSync(join(root, 'dist/index.html'))) {
    throw new Error('Build the web app first (pnpm build): dist/index.html is missing.');
  }

  const env = { ...process.env, VITE_APP_VERSION: version, SABLE_IDENTIFIER: IDENTIFIER };
  execFileSync(process.execPath, [join(electron, 'build.mjs'), '--release'], {
    stdio: 'inherit',
    env,
  });

  // electron-builder's YAML parser, loaded here so the tests need no installed packages.
  const { dump, load } = await import('../../electron/yaml.mjs');
  const sableConfig = load(readFileSync(join(electron, 'electron-builder.yml'), 'utf8'));
  const temporary = mkdtempSync(join(tmpdir(), 'zobel-desktop-'));
  try {
    const config = join(temporary, 'electron-builder.yml');
    writeFileSync(
      config,
      dump({ extends: `file:${zobelConfig}`, extraResources: zobelExtraResources(sableConfig) })
    );
    const builder = createRequire(join(electron, 'package.json')).resolve(
      'electron-builder/cli.js'
    );
    execFileSync(
      process.execPath,
      [
        builder,
        '--linux',
        'AppImage',
        '--x64',
        '--publish',
        'never',
        `-c.extraMetadata.version=${version}`,
        '--config',
        config,
      ],
      { cwd: electron, stdio: 'inherit', env }
    );
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
