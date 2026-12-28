import { expect, test } from 'vitest';
import { naturalSearch } from './natural-search';

const now = new Date(2026, 11, 28, 12);
test.each([
  ['Fotos von Max letzten Sommer', 'after:2026-06-01 before:2026-09-01 has:image from:Max'],
  ['Standorte gestern', 'on:2026-12-27 has:location'],
  ['show me PDFs from Alice last month', 'during:2026-11 has:pdf from:Alice'],
  [
    'Zeig mir alle Bilder von Tom letzte Woche',
    'after:2026-12-21 before:2026-12-28 has:image from:Tom',
  ],
  [
    'wie hieß nochmal das Restaurant, das mir Max letzten Sommer empfohlen hat?',
    'after:2026-06-01 before:2026-09-01 from:Max Restaurant',
  ],
  ['Sprachnachrichten von Mia', 'has:audio from:Mia'],
  ['yesterday ticket', 'on:2026-12-27 ticket'],
  ['Heute im Büro', 'on:2026-12-28 Büro'],
  ['Alle Dokumente vom 7.9.2025', 'on:2025-09-07 has:file'],
  ['Photos in June 2024', 'during:2024-06 has:image'],
  ['Sprachnachrichten im März 2024', 'during:2024-03 has:audio'],
  ['Links im Jahr 2023', 'during:2023 has:link'],
  ['Orte vorgestern', 'on:2026-12-26 has:location'],
])('offers editable filters for %s', (input, result) => {
  expect(naturalSearch(input, now)).toBe(result);
});

test('my own messages and explicit names of joined rooms become exact filters', () => {
  const rooms = [
    { name: 'Sport', joined: true },
    { name: 'Sport Familie', joined: true },
    { name: 'Other', joined: false },
  ];
  expect(
    naturalSearch('Videos von mir im Chat Sport Familie gestern', now, '@me:host', rooms)
  ).toBe('in:"Sport Familie" on:2026-12-27 has:video from:@me:host');
  expect(naturalSearch('in room Other', now, '@me:host', rooms)).toBeNull();
});

test.each(['', 'pizza', 'has:location', 'photos -food', '"photos" yesterday', 'x'.repeat(500)])(
  'does not rewrite %s',
  (input) => {
    expect(naturalSearch(input, now)).toBeNull();
  }
);
