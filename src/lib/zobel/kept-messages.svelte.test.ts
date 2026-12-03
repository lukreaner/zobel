import { describe, expect, test } from 'vitest';

import type { TimelineItemView } from '#src/generated/protocol';

import { KEEP_MS, keepable } from './kept-messages.svelte.js';

const NOW = 1_800_000_000_000;

function item(kind: string, eventId: string | null, timestamp = NOW): TimelineItemView {
  return { event_id: eventId, timestamp, content: { kind } } as unknown as TimelineItemView;
}

describe('which messages get a copy', () => {
  test('what people send', () => {
    for (const kind of ['message', 'image', 'video', 'sticker', 'file', 'audio', 'poll']) {
      expect(keepable(item(kind, '$event'), NOW), kind).toBe(true);
    }
  });

  test('not what happens in a room, nor what is already deleted', () => {
    for (const kind of [
      'membership',
      'state_event',
      'redacted',
      'date_divider',
      'unable_to_decrypt',
    ]) {
      expect(keepable(item(kind, '$event'), NOW), kind).toBe(false);
    }
  });

  test('not a message still being sent', () => {
    expect(keepable(item('message', null), NOW)).toBe(false);
  });

  test('not one older than the copies are kept', () => {
    expect(keepable(item('message', '$old', NOW - KEEP_MS - 1), NOW)).toBe(false);
    expect(keepable(item('message', '$new', NOW - KEEP_MS + 60_000), NOW)).toBe(true);
  });
});
