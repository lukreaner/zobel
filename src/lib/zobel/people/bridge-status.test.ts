import { expect, test } from 'vitest';
import type { TimelineItemView } from '#src/generated/protocol';
import { bridgeWarning } from './bridge-status';

const now = 90_000_000;
const bot = '@bridge:server';
const item = (sender: string, body: string, timestamp: number) =>
  ({
    sender,
    timestamp,
    content: { kind: 'message', body },
  }) as TimelineItemView;

test('only recent bot errors warn, until a recovery or newer status check', () => {
  const failed = item(bot, 'Not connected', now - 100);
  const recovered = item(bot, 'Reconnected', now - 75);
  const unknown = () => undefined;
  expect(bridgeWarning([failed], [bot], unknown, now)).toBe(true);
  expect(bridgeWarning([failed], ['@other:server'], unknown, now)).toBe(false);
  expect(bridgeWarning([failed], [bot], unknown, now * 2)).toBe(false);
  expect(bridgeWarning([failed, recovered], [bot], unknown, now)).toBe(false);
  expect(
    bridgeWarning([failed], [bot], () => ({ state: 'in', checkedAt: now, detail: null }), now)
  ).toBe(false);
  expect(
    bridgeWarning([], [bot], () => ({ state: 'out', checkedAt: now, detail: null }), now)
  ).toBe(true);
});
