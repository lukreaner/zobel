import { afterEach, describe, expect, test } from 'vitest';

import {
  parseRoomChoices,
  roomLinkPreviewsDocument,
  roomShowsLinkPreviews,
  setRoomShowsLinkPreviews,
} from './room-link-previews.svelte.js';

const ROOM = '!newsletters:example.org';
const OTHER = '!friends:example.org';

afterEach(() => {
  setRoomShowsLinkPreviews(ROOM, true);
  setRoomShowsLinkPreviews(OTHER, true);
});

describe('chats with link previews switched off', () => {
  test('every chat shows link previews until it is switched off', () => {
    expect(roomShowsLinkPreviews(ROOM)).toBe(true);

    setRoomShowsLinkPreviews(ROOM, false);

    expect(roomShowsLinkPreviews(ROOM)).toBe(false);
    expect(roomShowsLinkPreviews(OTHER)).toBe(true);
  });

  test('outside a chat nothing is switched off', () => {
    expect(roomShowsLinkPreviews(null)).toBe(true);
    expect(roomShowsLinkPreviews(undefined)).toBe(true);
  });

  test('only chats switched off are read back', () => {
    expect(parseRoomChoices({ [ROOM]: false, [OTHER]: true, broken: 'no' })).toEqual([
      [ROOM, false],
    ]);
    expect(parseRoomChoices(null)).toEqual([]);
    expect(parseRoomChoices([ROOM])).toEqual([]);
  });

  test('the choices travel to the other devices', () => {
    setRoomShowsLinkPreviews(ROOM, false);
    const { content } = roomLinkPreviewsDocument.snapshot();

    setRoomShowsLinkPreviews(ROOM, true);
    expect(roomLinkPreviewsDocument.adopt(content)).toBe(true);

    expect(roomShowsLinkPreviews(ROOM)).toBe(false);
  });

  test('an unknown document on the account changes nothing here', () => {
    setRoomShowsLinkPreviews(ROOM, false);

    expect(roomLinkPreviewsDocument.adopt({ v: 99, rooms: {} })).toBe(false);
    expect(roomShowsLinkPreviews(ROOM)).toBe(false);
  });
});
