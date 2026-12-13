import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { linuxIcons } from './zobel-linux-icons';

test('only packaged Linux icons can be selected and the choice survives a restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zobel-icons-'));
  const load = () => linuxIcons(root, join(root, 'config'), 'wink.png');
  try {
    expect(load()).toBeNull();
    const directory = join(root, 'zobel-icons');
    await mkdir(directory);
    const icon = join(directory, 'ic_launcher_zobel_doze_round.png');
    await writeFile(icon, 'icon');
    await writeFile(join(directory, 'other.png'), '');
    const icons = load();
    expect(icons?.list()).toEqual({ available: ['zobel_doze'], current: null });
    await expect(icons?.choose('../other.png')).rejects.toThrow();
    await icons?.choose('zobel_doze');
    expect(load()?.path()).toBe(icon);
    await icons?.choose(null);
    expect(load()?.path()).toBe('wink.png');
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
