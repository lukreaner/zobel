import { describe, expect, test } from 'vitest';

import {
  mergeThreadReads,
  noteThreadRead,
  parseThreadReads,
  threadReadSince,
  threadReadUntil,
  threadReadsDocument,
} from './thread-reads.svelte.js';

const NOW = Date.now();

describe('read threads kept by Zobel', () => {
  test('count as read up to the newest message read in them', () => {
    noteThreadRead('!room', '$root', NOW - 1000);
    expect(threadReadUntil('!room', '$root')).toBe(NOW - 1000);
    expect(threadReadSince('!room', '$root', NOW - 2000)).toBe(true);
    expect(threadReadSince('!room', '$root', NOW)).toBe(false);
    expect(threadReadSince('!room', '$other', NOW - 2000)).toBe(false);
  });

  test('never go back to an earlier time', () => {
    noteThreadRead('!room', '$later', NOW - 500);
    noteThreadRead('!room', '$later', NOW - 5000);
    expect(threadReadUntil('!room', '$later')).toBe(NOW - 500);
  });

  test('drop what is not a thread and a time, and what is a month old', () => {
    expect(
      parseThreadReads(
        {
          '!a $b': NOW,
          '!a $old': NOW - 40 * 24 * 60 * 60 * 1000,
          nospace: NOW,
          '!a $c': 'soon',
        },
        NOW
      )
    ).toEqual([['!a $b', NOW]]);
    expect(parseThreadReads(['!a $b'])).toEqual([]);
  });

  test('merge with the later time of each thread', () => {
    expect(
      mergeThreadReads(
        { reads: { '!a $b': NOW - 10, '!a $c': NOW - 5 } },
        { reads: { '!a $b': NOW - 1 } },
        null
      )
    ).toEqual({ '!a $b': NOW - 1, '!a $c': NOW - 5 });
  });

  test('take in what other devices read', () => {
    expect(threadReadsDocument.adopt({ v: 1, reads: { '!x $y': NOW - 3 } })).toBe(true);
    expect(threadReadUntil('!x', '$y')).toBe(NOW - 3);
  });
});
