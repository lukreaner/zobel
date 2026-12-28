import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('#lib/platform/os.js', () => ({ isAndroid: vi.fn(() => true) }));
import { invoke } from '@tauri-apps/api/core';
import { isAndroid } from '#lib/platform/os.js';
import { publishAndroidQuiet } from './android-quiet.js';

beforeEach(() => {
  vi.mocked(invoke).mockReset();
});

test('sends only resolved IDs and policy for the selected account', async () => {
  const schedule = {
    from: '22:30',
    until: '07:30',
    days: [0, 5],
    scheduled: true,
    repeat: true,
    calls: false,
    direct: false,
    mentions: true,
  };
  const override = { id: '', until: 12345 };
  await publishAndroidQuiet(
    '@one:test',
    [
      {
        id: 'q1',
        allowed: ['!resolved:test'],
        blocked: [],
        profile: {
          type: 'quiet',
          name: 'Private label',
          networks: ['Private network'],
          hide: true,
          allowed: [],
          muted: [],
          ...schedule,
        },
      },
    ],
    override
  );
  const [command, args] = vi.mocked(invoke).mock.calls[0];
  expect(command).toBe('set_android_quiet');
  expect(args).toMatchObject({ owner: '@one:test' });
  expect(JSON.parse((args as { rules: string }).rules)).toStrictEqual({
    rules: [
      { id: 'q1', allowed: ['!resolved:test'], blocked: [], targeted: true, profile: schedule },
    ],
    override,
  });
});

test('empty profiles clear one account, signing out or running on the web leaves others untouched', async () => {
  await publishAndroidQuiet('@two:test', [], null);
  await publishAndroidQuiet(null, [], null);
  vi.mocked(isAndroid).mockReturnValueOnce(false);
  await publishAndroidQuiet('@one:test', [], null);
  expect(invoke).toHaveBeenCalledExactlyOnceWith('set_android_quiet', {
    owner: '@two:test',
    rules: JSON.stringify({ rules: [], override: null }),
  });
});
