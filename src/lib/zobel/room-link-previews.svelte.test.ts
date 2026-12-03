import { afterEach, describe, expect, test } from 'vitest';

import {
  parseRoomChoices,
  parseThreadChoices,
  roomLinkPreviewsDocument,
  roomShowsLinkPreviews,
  setRoomShowsLinkPreviews,
  setThreadShowsLinkPreviews,
  threadHasOwnLinkPreviewChoice,
  threadShowsLinkPreviews,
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

describe('threads with a choice of their own', () => {
  const ROOT = '$thread-root';

  afterEach(() => {
    setThreadShowsLinkPreviews(ROOM, ROOT, roomShowsLinkPreviews(ROOM));
  });

  test('a thread follows its chat until it is switched itself', () => {
    expect(threadShowsLinkPreviews(ROOM, ROOT)).toBe(true);
    setRoomShowsLinkPreviews(ROOM, false);
    expect(threadShowsLinkPreviews(ROOM, ROOT)).toBe(false);

    setThreadShowsLinkPreviews(ROOM, ROOT, true);

    expect(threadShowsLinkPreviews(ROOM, ROOT)).toBe(true);
    expect(threadHasOwnLinkPreviewChoice(ROOM, ROOT)).toBe(true);
    expect(roomShowsLinkPreviews(ROOM)).toBe(false);
  });

  test('a thread switched off keeps its chat showing previews', () => {
    setThreadShowsLinkPreviews(ROOM, ROOT, false);

    expect(threadShowsLinkPreviews(ROOM, ROOT)).toBe(false);
    expect(threadShowsLinkPreviews(ROOM, '$another')).toBe(true);
    expect(roomShowsLinkPreviews(ROOM)).toBe(true);
  });

  test('switching a thread back to its chat’s choice forgets it', () => {
    setThreadShowsLinkPreviews(ROOM, ROOT, false);
    setThreadShowsLinkPreviews(ROOM, ROOT, true);

    expect(threadHasOwnLinkPreviewChoice(ROOM, ROOT)).toBe(false);
  });

  test('the threads travel to the other devices', () => {
    setThreadShowsLinkPreviews(ROOM, ROOT, false);
    const { content } = roomLinkPreviewsDocument.snapshot();
    expect(content).toMatchObject({ threads: { [ROOM]: { [ROOT]: false } } });

    setThreadShowsLinkPreviews(ROOM, ROOT, true);
    expect(roomLinkPreviewsDocument.adopt(content)).toBe(true);

    expect(threadShowsLinkPreviews(ROOM, ROOT)).toBe(false);
  });

  test('a document of an older Zobel, without threads, leaves them here', () => {
    setThreadShowsLinkPreviews(ROOM, ROOT, false);

    expect(roomLinkPreviewsDocument.adopt({ v: 1, rooms: {} })).toBe(true);

    expect(threadShowsLinkPreviews(ROOM, ROOT)).toBe(false);
  });

  test('only well-formed thread choices are read back', () => {
    expect(
      parseThreadChoices({ [ROOM]: { [ROOT]: false, broken: 'no' }, other: 'x', list: [] })
    ).toEqual([[`${ROOM} ${ROOT}`, false]]);
    expect(parseThreadChoices(null)).toEqual([]);
  });
});
