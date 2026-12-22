import { expect, test } from 'vitest';

import { readCatalogue, routeFor, verified } from './models';

const hash = 'a'.repeat(64);
const file = (pair: string, fileType: string, version = '1.0', more = {}) => {
  const [fromLang, toLang] = pair.split('-');
  return {
    fromLang,
    toLang,
    fileType,
    version,
    attachment: { location: `${pair}/${fileType}/${version}`, size: 10, hash },
    ...more,
  };
};

test('the newest released files of each complete direction are taken', () => {
  const directions = readCatalogue({
    data: [
      file('tr-en', 'model'),
      file('tr-en', 'model', '2.1'),
      file('tr-en', 'model', '2.0'),
      file('tr-en', 'model', '9.0', { filter_expression: "env.channel == 'nightly'" }),
      file('tr-en', 'lex'),
      file('tr-en', 'vocab'),
      file('en-ja', 'model'),
      file('en-ja', 'lex'),
      file('en-ja', 'srcvocab'),
      file('en-ja', 'trgvocab'),
      file('xx-en', 'model'),
      { ...file('de-en', 'model'), attachment: { location: 'x', size: 1, hash: 'nope' } },
      null,
    ],
  });
  expect([...directions.keys()].sort()).toEqual(['en-ja', 'tr-en']);
  const turkish = directions.get('tr-en');
  expect(turkish?.size).toBe(30);
  expect(turkish?.files.find((entry) => entry.kind === 'model')?.location).toBe('tr-en/model/2.1');
  expect(readCatalogue('nonsense').size).toBe(0);
});

test('two languages other than English go by way of it', () => {
  expect(routeFor('tr', 'de')).toEqual(['tr-en', 'en-de']);
  expect(routeFor('en', 'de')).toEqual(['en-de']);
  expect(routeFor('zh', 'en')).toEqual(['zh-Hans-en']);
  expect(routeFor('no', 'de')).toEqual(['nb-en', 'en-de']);
  expect(routeFor('de', 'de')).toEqual([]);
});

test('a file only counts with its size and checksum', async () => {
  const bytes = new TextEncoder().encode('abc');
  const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const known = { kind: 'model', location: '', size: 3, hash: abc } as const;
  expect(await verified(bytes, known)).toBe(true);
  expect(await verified(bytes, { ...known, hash })).toBe(false);
  expect(await verified(bytes, { ...known, size: 4 })).toBe(false);
});
