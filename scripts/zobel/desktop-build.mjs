#!/usr/bin/env node
// Builds the desktop app as Zobel: Sable's Electron package with Zobel's name, icon and identity
// (zobel/desktop/electron-builder.yml), for the system it runs on:
//
//   pnpm build                                        # the web app, into dist
//   node scripts/zobel/desktop-build.mjs --version 1.2.0 [--arch x64|arm64]
//
// The native core is Rust compiled for this machine, so each system and architecture builds on
// its own machine (the release workflow has one runner each). Needs what Sable's Electron build
// needs: Rust, and on Linux libclang and libpipewire's headers. Writes to electron/release:
// - Linux: zobel-<version>-<x86_64|arm64>.AppImage and latest-linux[-arm64].yml;
// - Windows: zobel-<version>-<x64|arm64>.exe (installer), its .blockmap and latest.yml;
// - macOS: zobel-<version>-<x64|arm64>.dmg, signed ad hoc only.
// The .yml files are the feeds the installed app reads (electron/src/updater.ts); the release
// workflow merges the two Windows ones and attaches them to the release. macOS installs only
// updates signed by the same developer, so the Mac app is built without updates of its own.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export const IDENTIFIER = 'io.github.lukreaner.zobel';
export const TRAY_ICONS = {
  'sable-tray.png': '../zobel/desktop/icon.png',
  'sable-tray.ico': '../zobel/desktop/icon.ico',
};

/** electron-builder's platform flag and package for each system. */
export const PLATFORMS = {
  linux: { flag: '--linux', target: 'AppImage' },
  win32: { flag: '--win', target: 'nsis' },
  darwin: { flag: '--mac', target: 'dmg' },
};

/** electron-builder's arguments for a system and architecture. */
export function builderArguments(platform, arch, version) {
  const entry = PLATFORMS[platform];
  if (!entry) throw new Error(`Zobel builds no desktop app for ${platform}`);
  if (arch !== 'x64' && arch !== 'arm64') throw new Error(`Unknown architecture ${arch}`);
  const args = [entry.flag, entry.target, `--${arch}`, '--publish', 'never'];
  args.push(`-c.extraMetadata.version=${version}`);
  // Without a developer certificate, macOS would turn every update away.
  if (platform === 'darwin') args.push('-c.extraMetadata.autoUpdate=false');
  return args;
}

const root = resolve(import.meta.dirname, '../..');
const electron = join(root, 'electron');
const zobelConfig = join(root, 'zobel/desktop/electron-builder.yml');

/** Sable's extra resources with Zobel's icon in the tray (PNG on Linux and macOS, ICO on Windows). */
export function zobelExtraResources(sableConfig) {
  const resources = sableConfig.extraResources ?? [];
  const found = new Map(Object.keys(TRAY_ICONS).map((name) => [name, 0]));
  const swapped = resources.map((resource) => {
    const icon = TRAY_ICONS[resource?.to];
    if (!icon) return resource;
    found.set(resource.to, found.get(resource.to) + 1);
    return { ...resource, from: icon };
  });
  for (const [name, count] of found) {
    if (count !== 1) {
      throw new Error(
        `Expected one "${name}" in electron/electron-builder.yml, found ${count}: Sable changed how it ships the tray icon.`
      );
    }
  }
  return swapped;
}

async function main() {
  const { values } = parseArgs({
    options: { version: { type: 'string' }, arch: { type: 'string', default: process.arch } },
  });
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
      [builder, ...builderArguments(process.platform, values.arch, version), '--config', config],
      { cwd: electron, stdio: 'inherit', env }
    );
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
