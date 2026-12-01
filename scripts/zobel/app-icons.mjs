#!/usr/bin/env node
// Adds Zobel's launcher icons (src/lib/zobel/app-icons/icons.json) to the Android app, next to
// Sable's (src-tauri/app-icons.json), and writes Zobel's main icon to zobel/android/res:
//
//   node scripts/zobel/app-icons.mjs
//   node scripts/zobel/app-icons.mjs --notification-only   # only the status bar icon
//   node scripts/zobel/app-icons.mjs --platforms-only      # only desktop and iOS (zobel/desktop, zobel/ios)
//
// Needs Playwright's Chromium (`pnpm exec playwright install chromium`) to render the SVGs.
// It uses the generator of tauri-plugin-app-icon, the plugin Sable switches icons with, at the
// revision src-tauri/Cargo.toml pins. The generator writes the resources of Zobel's icons only,
// so Sable's stay byte for byte as Sable committed them, and the manifest gets one launcher alias
// per icon, Zobel's before Sable's. The main icon's resources are named like Sable's
// (ic_launcher…); scripts/zobel/android/zobel.init.gradle lays them over Sable's when building
// Zobel. Commit what it changes. Run it again after changing Zobel's
// icons, or when a merge from Sable has rewritten the aliases in AndroidManifest.xml.
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '../..');
const tauri = join(root, 'src-tauri');
const zobelConfigPath = join(root, 'src/lib/zobel/app-icons/icons.json');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

/** The plugin's checkout at the pinned revision: Cargo's own, or a fresh clone. */
function pluginDirectory(temporary) {
  const cargoToml = readFileSync(join(tauri, 'Cargo.toml'), 'utf8');
  const pin = cargoToml.match(
    /^tauri-plugin-app-icon\s*=.*git\s*=\s*"([^"]+)".*rev\s*=\s*"([^"]+)"/m
  );
  if (!pin)
    throw new Error('src-tauri/Cargo.toml does not pin tauri-plugin-app-icon by git revision');
  const [, url, rev] = pin;

  const checkouts = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'git/checkouts');
  if (existsSync(checkouts)) {
    for (const entry of readdirSync(checkouts)) {
      if (!entry.startsWith('tauri-plugin-app-icon-')) continue;
      const candidate = join(checkouts, entry, rev.slice(0, 7));
      if (existsSync(join(candidate, 'scripts/generate-android.mjs'))) return candidate;
    }
  }

  const clone = join(temporary, 'plugin');
  run('git', ['init', '--quiet', clone]);
  run('git', ['-C', clone, 'fetch', '--quiet', '--depth=1', url, rev]);
  run('git', ['-C', clone, 'checkout', '--quiet', 'FETCH_HEAD']);
  return clone;
}

const sable = JSON.parse(readFileSync(join(tauri, 'app-icons.json'), 'utf8'));
const zobel = JSON.parse(readFileSync(zobelConfigPath, 'utf8'));

const sableIds = new Set(sable.icons.map((icon) => icon.id));
const clashes = zobel.icons.filter((icon) => sableIds.has(icon.id));
if (clashes.length) throw new Error(`Sable has icons named ${clashes.map((i) => i.id).join(', ')}`);

const android = {
  ...sable.android,
  resourcesDirectory: resolve(tauri, sable.android.resourcesDirectory),
  manifest: resolve(tauri, sable.android.manifest),
};
const fromConfig = (path) => resolve(dirname(zobelConfigPath), path);
const zobelIcons = zobel.icons.map((icon) => ({ ...icon, source: fromConfig(icon.source) }));
const mainIcon = { id: 'default', ...zobel.default, source: fromConfig(zobel.default.source) };
const mainMonochrome = { id: 'default_monochrome', source: fromConfig(zobel.default.monochrome) };

/**
 * Renders each SVG to a PNG with Chromium. `tauri icon` would render the SVGs itself with resvg,
 * whose noise and displacement filters come out unlike the browser's, and the picker shows the
 * SVGs in the WebView, that is in Chromium.
 */
async function renderWithChromium(icons, directory) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
    const rendered = [];
    for (const icon of icons) {
      if (!icon.source.endsWith('.svg')) {
        rendered.push(icon);
        continue;
      }
      const png = join(directory, `${icon.id}.png`);
      const svg = readFileSync(icon.source, 'utf8').replace(
        '<svg ',
        '<svg width="1024" height="1024" '
      );
      await page.setContent(`<body style="margin:0">${svg}</body>`);
      await page.screenshot({ path: png, omitBackground: true });
      rendered.push({ ...icon, source: png });
    }
    return rendered;
  } finally {
    await browser.close();
  }
}

const DENSITIES = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];

/** Writes Zobel's main icon as resources named like Sable's, for the release build to use. */
function writeMainIcon(icon, monochrome, temporary) {
  const out = join(root, 'zobel/android/res');
  rmSync(out, { recursive: true, force: true });
  const generate = (source, name) => {
    const directory = join(temporary, name);
    run('pnpm', ['tauri', 'icon', source, '--output', directory], { cwd: root });
    return join(directory, 'android');
  };
  const main = generate(icon.source, 'main');
  const mono = generate(monochrome.source, 'mono');
  for (const density of DENSITIES) {
    const target = join(out, `mipmap-${density}`);
    mkdirSync(target, { recursive: true });
    for (const name of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground']) {
      cpSync(join(main, `mipmap-${density}`, `${name}.png`), join(target, `${name}.png`));
    }
    cpSync(
      join(mono, `mipmap-${density}`, 'ic_launcher_foreground.png'),
      join(target, 'ic_launcher_adaptive_foreground.png')
    );
  }
  mkdirSync(join(out, 'mipmap-anydpi-v26'), { recursive: true });
  writeFileSync(
    join(out, 'mipmap-anydpi-v26', 'ic_launcher.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <foreground>
    <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.5%" />
  </foreground>
  <background android:drawable="@color/ic_launcher_background"/>
  <monochrome>
    <inset android:drawable="@mipmap/ic_launcher_adaptive_foreground" android:inset="16.5%" />
  </monochrome>
</adaptive-icon>
`
  );
  mkdirSync(join(out, 'values'), { recursive: true });
  writeFileSync(
    join(out, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">${icon.backgroundColor}</color>
</resources>
`
  );
}

/** Edge of the status bar icon in pixels: 24dp at each density, the size of Sable's own. */
const NOTIFICATION_PX = { mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 };

/**
 * Writes the icon that notifications carry in the status bar: a white shape on nothing, which
 * Android tints. Sable's `notification_icon` drawable points at `@mipmap/ic_notification`, so a
 * mipmap of that name in the build type's resources takes the place of Sable's bird.
 */
async function writeNotificationIcon() {
  const { chromium } = await import('@playwright/test');
  const svg = readFileSync(fromConfig(zobel.notification), 'utf8');
  const browser = await chromium.launch();
  try {
    for (const [density, size] of Object.entries(NOTIFICATION_PX)) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      const sized = svg.replace(
        '<svg ',
        `<svg width="${String(size)}" height="${String(size)}" style="display:block" `
      );
      await page.setContent(`<body style="margin:0">${sized}</body>`);
      const target = join(root, 'zobel/android/res', `mipmap-${density}`);
      mkdirSync(target, { recursive: true });
      await page.screenshot({ path: join(target, 'ic_notification.png'), omitBackground: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

/** iOS's app icon files, named as `tauri ios init` names them in AppIcon.appiconset. */
const IOS_ICON = /^AppIcon-.*\.png$/;

/**
 * Writes the main icon for the other platforms the release builds:
 * - zobel/desktop: icon.png (Linux), icon.ico (Windows), icon.icns (macOS) as a rounded tile on
 *   nothing, and the Windows installer's header and sidebar, which show Sable's logo otherwise;
 * - zobel/ios: the app icon set, filling the square (iOS rounds the corners itself).
 */
async function writePlatformIcons(temporary) {
  const { chromium } = await import('@playwright/test');
  const svg = readFileSync(mainIcon.source, 'utf8').replace(
    '<svg ',
    '<svg width="100%" height="100%" style="display:block" '
  );
  const desktop = join(root, 'zobel/desktop');
  const installer = join(tauri, 'icons/installer');
  const square = join(temporary, 'square.png');
  const tile = join(temporary, 'tile.png');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
    await page.setContent(`<body style="margin:0">${svg}</body>`);
    await page.screenshot({ path: square });
    // The same tile as the Linux icon so far: a small margin and round corners.
    await page.setContent(
      `<body style="margin:0;background:none"><div style="margin:32px;width:960px;height:960px;border-radius:184px;overflow:hidden">${svg}</div></body>`
    );
    await page.screenshot({ path: tile, omitBackground: true });

    // Sable's installer images with the logo painted over in their background colour.
    const dataUrl = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
    const images = [
      { name: 'nsis-header', width: 150, height: 57, x: 95, y: 1, size: 55 },
      { name: 'nsis-sidebar', width: 164, height: 314, x: 32, y: 72, size: 100 },
    ];
    for (const image of images) {
      const shot = await browser.newPage({
        viewport: { width: image.width, height: image.height },
      });
      await shot.setContent(
        `<body style="margin:0"><canvas width="${String(image.width)}" height="${String(image.height)}"></canvas></body>`
      );
      const png = await shot.evaluate(
        async ({ background, icon, image }) => {
          const load = (src) =>
            new Promise((resolve, reject) => {
              const element = new Image();
              element.onload = () => resolve(element);
              element.onerror = reject;
              element.src = src;
            });
          const canvas = document.querySelector('canvas');
          const context = canvas.getContext('2d');
          context.drawImage(await load(background), 0, 0);
          // The colour right of the logo, where nothing else is drawn.
          const [r, g, b] = context.getImageData(image.width - 1, image.height - 2, 1, 1).data;
          context.fillStyle = `rgb(${String(r)} ${String(g)} ${String(b)})`;
          context.fillRect(image.x - 4, image.y, image.size + 8, image.size);
          context.drawImage(await load(icon), image.x, image.y, image.size, image.size);
          return canvas.toDataURL('image/png');
        },
        {
          background: dataUrl(join(installer, `${image.name}.bmp`), 'image/bmp'),
          icon: dataUrl(tile, 'image/png'),
          image,
        }
      );
      writeFileSync(join(desktop, `${image.name}.bmp`), toBmp(png.split(',')[1], image));
      await shot.close();
    }
  } finally {
    await browser.close();
  }

  const generated = join(temporary, 'platforms');
  run('pnpm', ['tauri', 'icon', tile, '--output', join(generated, 'desktop')], { cwd: root });
  run('pnpm', ['tauri', 'icon', square, '--output', join(generated, 'ios')], { cwd: root });
  cpSync(tile, join(desktop, 'icon.png'));
  for (const name of ['icon.ico', 'icon.icns']) {
    cpSync(join(generated, 'desktop', name), join(desktop, name));
  }
  const ios = join(root, 'zobel/ios/AppIcon');
  rmSync(ios, { recursive: true, force: true });
  mkdirSync(ios, { recursive: true });
  for (const name of readdirSync(join(generated, 'ios/ios'))) {
    if (IOS_ICON.test(name)) cpSync(join(generated, 'ios/ios', name), join(ios, name));
  }
}

/** A 24-bit BMP, the format NSIS takes, from a PNG of the given size. */
function toBmp(base64Png, { width, height }) {
  const rgba = decodePng(Buffer.from(base64Png, 'base64'), width, height);
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const bmp = Buffer.alloc(54 + rowSize * height);
  bmp.write('BM', 0, 'latin1');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(rowSize * height, 34);
  for (let y = 0; y < height; y += 1) {
    const row = 54 + (height - 1 - y) * rowSize;
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      bmp[row + x * 3] = rgba[from + 2];
      bmp[row + x * 3 + 1] = rgba[from + 1];
      bmp[row + x * 3 + 2] = rgba[from];
    }
  }
  return bmp;
}

/** The pixels of a non-interlaced 8-bit RGBA PNG, as the browser's canvas writes it. */
function decodePng(png, width, height) {
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('latin1', offset + 4, offset + 8);
    if (type === 'IHDR' && (png[offset + 16] !== 8 || png[offset + 17] !== 6 || png[offset + 20])) {
      throw new Error('Expected a non-interlaced 8-bit RGBA PNG');
    }
    if (type === 'IDAT') chunks.push(png.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i += 1) {
      const left = i >= 4 ? pixels[y * stride + i - 4] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      const upLeft = y > 0 && i >= 4 ? pixels[(y - 1) * stride + i - 4] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        predicted = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      pixels[y * stride + i] = (line[i] + predicted) & 0xff;
    }
  }
  return pixels;
}

// `--notification-only` redraws just that icon, without the tools the launcher icons need.
if (process.argv.includes('--notification-only')) {
  await writeNotificationIcon();
  process.exit(0);
}

// `--platforms-only` redraws the desktop and iOS icons, without the Android generator.
if (process.argv.includes('--platforms-only')) {
  const temporary = mkdtempSync(join(tmpdir(), 'zobel-platform-icons-'));
  try {
    await writePlatformIcons(temporary);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  process.exit(0);
}

const temporary = mkdtempSync(join(tmpdir(), 'zobel-app-icons-'));
try {
  const plugin = pluginDirectory(temporary);
  const [main, mono, ...rendered] = await renderWithChromium(
    [mainIcon, mainMonochrome, ...zobelIcons],
    temporary
  );
  writeMainIcon(main, mono, temporary);
  await writeNotificationIcon();
  await writePlatformIcons(temporary);

  // The generator also rewrites the manifest; let it write a copy, and write the real one below
  // with every icon, so Sable's aliases stay.
  const scratchManifest = join(temporary, 'AndroidManifest.xml');
  writeFileSync(scratchManifest, readFileSync(android.manifest));
  const config = join(temporary, 'app-icons.json');
  writeFileSync(
    config,
    JSON.stringify({ android: { ...android, manifest: scratchManifest }, icons: rendered })
  );
  // `tauri icon` resolves from this repository's dependencies.
  run(process.execPath, [join(plugin, 'scripts/generate-android.mjs'), '--config', config], {
    cwd: root,
  });

  const { applyAliases } = await import(
    pathToFileURL(join(plugin, 'scripts/android-manifest.mjs'))
  );
  const manifest = readFileSync(android.manifest, 'utf8');
  writeFileSync(
    android.manifest,
    applyAliases(manifest, { android, icons: [...zobelIcons, ...sable.icons] })
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
