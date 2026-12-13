import { readFileSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The renderer chooses an ID. Only the installed AppImage supplies image paths. */
export function linuxIcons(resources: string, dataDir: string, primary: string) {
  const directory = join(resources, 'zobel-icons');
  const file = join(dataDir, 'launcher-icon');
  const choices = new Map<string, string>();
  try {
    for (const name of readdirSync(directory)) {
      const match = /^ic_launcher_(zobel_[a-z0-9_]+)_round\.png$/.exec(name);
      if (match) choices.set(match[1], join(directory, name));
    }
  } catch {
    return null;
  }
  if (!choices.size) return null;
  let current: string | null = null;
  try {
    const saved = readFileSync(file, 'utf8').trim();
    if (choices.has(saved)) current = saved;
  } catch {
    // First launch.
  }
  return {
    list: () => ({ available: [...choices.keys()], current }),
    path: () => (current && choices.get(current)) || primary,
    async choose(id: unknown) {
      if (id !== null && (typeof id !== 'string' || !choices.has(id))) {
        throw new Error('Unknown app icon');
      }
      await mkdir(dataDir, { recursive: true });
      await writeFile(file, id ?? '', 'utf8');
      current = id;
    },
  };
}
