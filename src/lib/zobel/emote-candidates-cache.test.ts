import { afterEach, expect, test, vi } from 'vitest';

import { cachedByHtml, clearEmoteCandidatesCache } from './emote-candidates-cache.js';

afterEach(clearEmoteCandidatesCache);

test('the same HTML is looked at once', () => {
  const find = vi.fn((html: string) => [{ source: html }]);
  expect(cachedByHtml('<img src="mxc://a/b">', find)).toEqual([
    { source: '<img src="mxc://a/b">' },
  ]);
  expect(cachedByHtml('<img src="mxc://a/b">', find)).toEqual([
    { source: '<img src="mxc://a/b">' },
  ]);
  expect(find).toHaveBeenCalledTimes(1);
  cachedByHtml('<b>other</b>', find);
  expect(find).toHaveBeenCalledTimes(2);
});

test('callers get copies they may change', () => {
  const find = () => [{ usage: ['emoticon'] }];
  const [first] = cachedByHtml('x', find);
  first?.usage.push('sticker');
  expect(cachedByHtml('x', find)).toEqual([{ usage: ['emoticon'] }]);
});

test('only the most recent HTML is kept', () => {
  const find = vi.fn((html: string) => [{ html }]);
  for (let index = 0; index < 501; index++) cachedByHtml(`message ${String(index)}`, find);
  cachedByHtml('message 500', find);
  expect(find).toHaveBeenCalledTimes(501);
  cachedByHtml('message 0', find);
  expect(find).toHaveBeenCalledTimes(502);
});
