import { expect, test, vi } from 'vitest';
import { changeGrant, grants } from './automatic';

vi.mock('#lib/settings/media-previews.svelte.js', () => ({
  mediaPreviewSettings: { shownIn: () => true },
}));

test('a separate consent timestamp applies to each chat and attachment type', () => {
  const images = [{ room: '!a', images: 123, pdfs: 0 }];
  expect(changeGrant([], '!a', true, false, true, 123)).toEqual(images);
  const both = changeGrant(images, '!a', true, true, true, 456);
  expect(both).toEqual([{ room: '!a', images: 123, pdfs: 456 }]);
  expect(changeGrant(images, '!a', true, true, false, 789)).toBeNull();
  expect(changeGrant(images, '!a', false, false, false, 789)).toEqual([]);
  expect(changeGrant(images, '!b', false, true, true, 234)).toEqual([
    ...images,
    { room: '!b', images: 0, pdfs: 234 },
  ]);
});

test('malformed or missing permissions never turn on automatic OCR', () => {
  expect(grants(null)).toEqual([]);
  expect(
    grants([
      { room: '!a', images: true, pdfs: 0 },
      { room: '!b', images: 0, pdfs: 0 },
      { room: '!c', images: -1, pdfs: 1 },
      { room: '@a', images: 123, pdfs: 0 },
      { room: '!d', images: 0, pdfs: 1.75 },
    ])
  ).toEqual([]);
});
