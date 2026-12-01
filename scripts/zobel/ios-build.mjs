#!/usr/bin/env node
// Builds the iOS and iPadOS app as Zobel, unsigned, on a Mac with Xcode, Rust and CocoaPods:
//
//   pnpm build                                        # the web app, into dist
//   node scripts/zobel/ios-build.mjs --version 1.2.0
//
// Sable's Xcode project (src-tauri/ios-project.yml) under Zobel's name, identifier and icon. Zobel
// has no Apple developer account, so nothing is signed: Xcode archives the app with signing
// switched off in the project and this script packs the archive's app into
// src-tauri/gen/apple/build/zobel-<version>-ios-unsigned.ipa. Sideloading tools (AltStore,
// SideStore, Sideloadly) sign it with the user's own Apple ID when they install it.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { IDENTIFIER } from './desktop-build.mjs';

const root = resolve(import.meta.dirname, '../..');
const apple = join(root, 'src-tauri/gen/apple');

/** Sable's user-facing names in its Xcode project template, and Zobel's. */
const TEMPLATE_NAMES = [
  // Permission prompts: "Sable uses your microphone …".
  [/^(\s+NS\w+UsageDescription: )Sable /gm, '$1Zobel '],
  // The names of the share, notification and screen broadcast extensions.
  [/^(\s+CFBundleDisplayName: )Sable$/gm, '$1Zobel'],
];

/**
 * Build settings for every target (all of them use the setting group `app`): no signing. Tauri
 * starts xcodebuild with an environment of its own, so XCODE_XCCONFIG_FILE does not reach it.
 * Sable's template already signs the extensions ad hoc in that case, with their entitlements.
 */
const UNSIGNED_SETTINGS = [
  'CODE_SIGNING_ALLOWED: NO',
  'CODE_SIGNING_REQUIRED: NO',
  'CODE_SIGN_IDENTITY: ""',
  'CODE_SIGN_STYLE: Manual',
];
const SETTING_GROUP = /^settingGroups:\n {2}app:\n {4}base:\n/m;

/**
 * Sable's Xcode project template with Zobel's name wherever the user reads it, and without
 * signing.
 */
export function zobelIosTemplate(template) {
  if (!SETTING_GROUP.test(template)) {
    throw new Error(
      'src-tauri/ios-project.yml has no setting group "app": Sable changed its iOS project.'
    );
  }
  let result = template.replace(
    SETTING_GROUP,
    (group) => `${group}${UNSIGNED_SETTINGS.map((line) => `      ${line}\n`).join('')}`
  );
  for (const [pattern, replacement] of TEMPLATE_NAMES) {
    const matches = result.match(pattern)?.length ?? 0;
    if (matches === 0) {
      throw new Error(
        `src-tauri/ios-project.yml no longer matches ${pattern}: Sable changed its iOS project.`
      );
    }
    result = result.replace(pattern, replacement);
  }
  return result;
}

/**
 * The configuration merged over Sable's (tauri.conf.json and tauri.ios.conf.json) with
 * `--config`. `null` removes Sable's development team, which only Sable can sign with.
 */
export function zobelIosConfig(version, template) {
  return {
    productName: 'Zobel',
    version,
    identifier: IDENTIFIER,
    // The workflow builds the web app beforehand.
    build: { beforeBuildCommand: '' },
    bundle: { iOS: { template, developmentTeam: null } },
  };
}

function run(command, args) {
  execFileSync(command, args, { cwd: root, stdio: 'inherit' });
}

function findAll(directory, test, found = []) {
  if (!existsSync(directory)) return found;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (test(entry)) found.push(path);
    else if (entry.isDirectory()) findAll(path, test, found);
  }
  return found;
}

async function main() {
  const { values } = parseArgs({ options: { version: { type: 'string' } } });
  const { version } = values;
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Pass the version to build, e.g. --version 1.2.0');
  }
  if (!existsSync(join(root, 'dist/index.html'))) {
    throw new Error('Build the web app first (pnpm build): dist/index.html is missing.');
  }

  const temporary = mkdtempSync(join(tmpdir(), 'zobel-ios-'));
  try {
    const template = join(temporary, 'ios-project.yml');
    writeFileSync(
      template,
      zobelIosTemplate(readFileSync(join(root, 'src-tauri/ios-project.yml'), 'utf8'))
    );
    const config = join(temporary, 'tauri.zobel.conf.json');
    writeFileSync(config, JSON.stringify(zobelIosConfig(version, template)));

    rmSync(apple, { recursive: true, force: true });
    run('pnpm', ['tauri', 'ios', 'init', '--ci', '--config', config]);

    // Zobel's icon in place of Sable's (scripts/zobel/app-icons.mjs draws it).
    const [iconSet] = findAll(apple, (entry) => entry.name === 'AppIcon.appiconset');
    if (!iconSet) throw new Error('tauri ios init wrote no AppIcon.appiconset');
    const icons = join(root, 'zobel/ios/AppIcon');
    for (const name of readdirSync(icons)) {
      if (!existsSync(join(iconSet, name))) {
        throw new Error(`AppIcon.appiconset has no ${name}: tauri names its iOS icons otherwise.`);
      }
      cpSync(join(icons, name), join(iconSet, name));
    }

    // The archive needs no signature; exporting it as an IPA does, so that step fails and the
    // archive is packed below.
    try {
      run('pnpm', ['tauri', 'ios', 'build', '--ci', '--target', 'aarch64', '--config', config]);
    } catch {
      console.log('The export failed as expected without a signature; packing the archive.');
    }

    const archives = findAll(join(apple, 'build'), (entry) => entry.name.endsWith('.xcarchive'));
    if (archives.length !== 1) {
      throw new Error(`Expected one Xcode archive, found ${String(archives.length)}`);
    }
    const applications = join(archives[0], 'Products/Applications');
    const apps = existsSync(applications)
      ? readdirSync(applications).filter((name) => name.endsWith('.app'))
      : [];
    if (apps.length !== 1) throw new Error(`Expected one app in ${archives[0]}`);

    const payload = join(temporary, 'Payload');
    mkdirSync(payload);
    cpSync(join(applications, apps[0]), join(payload, apps[0]), { recursive: true });
    const ipa = join(apple, 'build', `zobel-${version}-ios-unsigned.ipa`);
    rmSync(ipa, { force: true });
    // ditto keeps the bundle's symbolic links and permissions, as Xcode's own export does.
    execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', payload, ipa], {
      stdio: 'inherit',
    });
    console.log(`Wrote ${ipa}`);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
