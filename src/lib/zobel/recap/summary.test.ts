import { expect, test } from 'vitest';
import type { TimelineItemView } from '#src/generated/protocol';
import {
  collectLines,
  dividerMarker,
  groupedHighlights,
  summarize,
  voiceSummary,
  type Batch,
} from './summary.js';

function incoming(event_id: string, timestamp: number, body: string): TimelineItemView {
  return {
    event_id,
    timestamp,
    sender: '@a:local',
    sender_name: 'Alba',
    mention: 'none',
    visibility: 'always',
    content: { kind: 'message', body, html: body },
  } as TimelineItemView;
}
const batch: Batch = {
  owner: '@me:local',
  roomId: '!a',
  marker: '$read',
  unread: 2,
  items: [
    incoming('$read', 1, 'Old news'),
    incoming('$one', 2, 'The gig moved to Friday. See you there.'),
    incoming('$two', 3, 'Kannst du uns mitnehmen?'),
  ],
  hits: [],
  displayName: (id) => id,
  transcript: () => undefined,
};

test('a recap uses the original read marker and keeps source IDs and exact passages', () => {
  const { unread, approximate } = collectLines(batch);
  expect(approximate).toBe(false);
  expect(summarize(unread)).toMatchObject([
    { kind: 'change', id: '$one', text: 'The gig moved to Friday.' },
    { kind: 'question', id: '$two', text: 'Kannst du uns mitnehmen?' },
  ]);
});

test('missing markers fall back to the unread count and stale indexed redactions stay hidden', () => {
  const hit = {
    room_id: '!a',
    event_id: '$redacted',
    origin_server_ts: 8,
    sender: '@a:local',
    body: 'secret',
  };
  const entry = incoming('$redacted', 8, 'secret');
  const { unread, approximate } = collectLines({
    ...batch,
    marker: null,
    hits: [hit, { ...hit, room_id: '!b', event_id: '$other' }],
    items: [
      ...batch.items,
      { ...entry, redacted_on_ban: true },
      { ...incoming('$mine', 10, 'my reply'), is_own: true },
      incoming('$hidden', 11, 'data-mx-spoiler'),
    ],
  });
  expect(approximate).toBe(true);
  expect(unread.map((entry) => entry.id)).toEqual(['$one', '$two']);
});

test('soundbites favour questions and plans and remove duplicates', () => {
  expect([
    ...voiceSummary([
      'Hey!',
      'wow',
      'Raum ist reserviert.',
      'Raum ist reserviert.',
      'Wie kommst du hin?',
      'OK',
    ]),
  ]).toEqual([3, 4]);
});

test('the first event after the SDK divider counts even with an identical timestamp', () => {
  const divider = { event_id: null, content: { kind: 'read_marker' } } as TimelineItemView;
  const items = [incoming('$before', 120, 'Old'), divider, incoming('$after', 120, 'New')];
  const marker = dividerMarker(items);
  expect(marker).toBe('$before');
  const { unread, approximate } = collectLines({ ...batch, marker, items });
  expect(approximate).toBe(false);
  expect(unread.map((line) => line.id)).toEqual(['$after']);
});

test('group personal mentions first and keep the changed appointment in a long monologue', () => {
  const items = [
    ...batch.items,
    incoming(
      '$postponed',
      4,
      'Text '.repeat(130) + 'verschoben auf Dienstag ' + 'Text '.repeat(70)
    ),
    { ...incoming('$ping', 5, 'Bitte ruf mich an.'), mention: 'loud' as const },
    {
      ...incoming('$vote', 6, 'Voting'),
      content: { kind: 'poll', poll: { question: 'Start at noon?' } },
    } as TimelineItemView,
  ];
  const groups = groupedHighlights(collectLines({ ...batch, items }).unread);
  expect(groups.map((group) => group.kind)).toEqual(['mention', 'change', 'poll', 'question']);
  const change = groups[1].excerpts.find((line) => line.id === '$postponed');
  expect(change?.text).toContain('verschoben auf Dienstag');
  expect(change?.text.length).toBeLessThan(330);
});
