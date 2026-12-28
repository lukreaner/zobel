// Plan the release matrix before GitHub allocates runners. No pnpm install required.
import { appendFileSync } from 'node:fs';

const android = [
  { name: 'arm64', target: 'aarch64', flavor: 'arm64' },
  { name: 'x86_64', target: 'x86_64', flavor: 'x86_64' },
];

// Linux 24.04 keeps AppImages compatible with older distributions. Both Macs use
// Intel runners because Apple silicon runners have repeatedly failed to start.
// cross-cargo.sh builds a native arm64 core for the Apple silicon package.
const desktop = [
  { name: 'Linux x64', id: 'linux-x64', runner: 'ubuntu-24.04', arch: 'x64' },
  { name: 'Linux arm64', id: 'linux-arm64', runner: 'ubuntu-24.04-arm', arch: 'arm64' },
  { name: 'Windows x64', id: 'windows-x64', runner: 'windows-latest', arch: 'x64' },
  { name: 'Windows arm64', id: 'windows-arm64', runner: 'windows-11-arm', arch: 'arm64' },
  { name: 'macOS x64', id: 'macos-x64', runner: 'macos-26-intel', arch: 'x64' },
  {
    name: 'macOS arm64',
    id: 'macos-arm64',
    runner: 'macos-26-intel',
    arch: 'arm64',
    cross: 'aarch64-apple-darwin',
  },
];

export function buildPlan(target) {
  const full = target === 'full';
  const apks = android.filter((job) => full || target === `android-${job.name}`);
  const apps = desktop.filter((job) => full || target === job.id);
  if (!apks.length && !apps.length && target !== 'web' && target !== 'notes') {
    throw new Error(`Unknown test target: ${target}`);
  }
  // Android builds its own frontend. Every desktop package needs the shared web artifact.
  return { android: apks, desktop: apps, web: target === 'web' || apps.length > 0 };
}

if (import.meta.main) {
  const plan = buildPlan(process.env.TEST_TARGET);
  for (const [key, value] of Object.entries(plan)) {
    // An empty output skips the entire job before GitHub expands its matrix.
    const output = Array.isArray(value) && !value.length ? '' : JSON.stringify(value);
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${output}\n`);
  }
}
