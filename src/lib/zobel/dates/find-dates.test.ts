import { expect, test } from 'vitest';

import { findDates } from './find-dates';

/** Monday, 21 December 2026, 14:00. */
const SENT = new Date(2026, 11, 21, 14, 0).getTime();

function read(text: string): string[] {
  const two = (n: number) => String(n).padStart(2, '0');
  const show = (time: number, allDay: boolean) => {
    const d = new Date(time);
    const day = `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    return allDay ? day : `${day} ${two(d.getHours())}:${two(d.getMinutes())}`;
  };
  return findDates(text, SENT).map(
    (date) =>
      `${text.slice(date.index, date.index + date.length)} → ${show(date.at, date.allDay)}${
        date.end === null ? '' : `–${show(date.end, false).slice(11)}`
      }`
  );
}

test.each([
  ['Morgen um 15 Uhr?', 'Morgen um 15 Uhr → 2026-12-22 15:00'],
  ['passt dir morgen 15:30?', 'morgen 15:30 → 2026-12-22 15:30'],
  ['Morgen früh ruf ich an', 'Morgen früh → 2026-12-22 08:00'],
  ['übermorgen abend um 8', 'übermorgen abend um 8 → 2026-12-23 20:00'],
  ['heute Abend Pizza?', 'heute Abend → 2026-12-21 19:00'],
  ['heute um 8 bei mir', 'heute um 8 → 2026-12-21 20:00'],
  ['Am Freitag um halb 4', 'Am Freitag um halb 4 → 2026-12-25 15:30'],
  ['Fr. 18:30 Uhr Training', 'Fr. 18:30 Uhr → 2026-12-25 18:30'],
  ['nächsten Montag um 9 Uhr', 'nächsten Montag um 9 Uhr → 2026-12-28 09:00'],
  ['Freitagabend dann', 'Freitagabend → 2026-12-25 19:00'],
  ['Mi, 23.12. um 10 Uhr', 'Mi, 23.12. um 10 Uhr → 2026-12-23 10:00'],
  ['Termin am 24.12.', 'am 24.12. → 2026-12-24'],
  ['am 3.1. gehts los', 'am 3.1. → 2027-01-03'],
  ['am 14. Februar 2027 um 19:00', 'am 14. Februar 2027 um 19:00 → 2027-02-14 19:00'],
  ['um 17 Uhr am Donnerstag', 'um 17 Uhr am Donnerstag → 2026-12-24 17:00'],
  ['morgen von 15 bis 17 Uhr', 'morgen von 15 bis 17 Uhr → 2026-12-22 15:00–17:00'],
  ['morgen 10-12 Uhr', 'morgen 10-12 Uhr → 2026-12-22 10:00–12:00'],
  ['bin um 16 Uhr da', 'um 16 Uhr → 2026-12-21 16:00'],
  ['bin um 8 Uhr da', 'um 8 Uhr → 2026-12-21 20:00'],
  ['in 2 Stunden', 'in 2 Stunden → 2026-12-21 16:00'],
  ['in einer halben Stunde', 'in einer halben Stunde → 2026-12-21 14:30'],
  ['in drei Tagen', 'in drei Tagen → 2026-12-24'],
  ['tomorrow at 3pm', 'tomorrow at 3pm → 2026-12-22 15:00'],
  ['at 3:30 pm on Friday', 'at 3:30 pm on Friday → 2026-12-25 15:30'],
  ['Dec 24th at 6pm', 'Dec 24th at 6pm → 2026-12-24 18:00'],
  ['dinner tonight at 7?', 'tonight at 7 → 2026-12-21 19:00'],
  ['next Tuesday at noon', 'next Tuesday at noon → 2026-12-22 12:00'],
  ['2027-01-05 09:00', '2027-01-05 09:00 → 2027-01-05 09:00'],
])('%s', (text, expected) => {
  expect(read(text)).toEqual([expected]);
});

test.each([
  'Guten Morgen!',
  'Guten Morgen, gut geschlafen?',
  'Das machen wir morgen',
  'Ich war um 10 Uhr da',
  'Um 8 Uhr war noch keiner da',
  'Das Video ist 15:30 lang',
  'kostet 24.12 €',
  'Version 24.12.1 ist da',
  '3 Stück, 2 davon für mich',
  'So 2 Leute kommen noch',
  'https://example.org/2026-12-24/15:30',
  'am 1.12. war das',
  '+49 170 1234567',
  'um 3 Euro teurer',
  'Wir sind 4 von 10',
])('nothing in: %s', (text) => {
  expect(read(text)).toEqual([]);
});

test('several times in one message, in order', () => {
  expect(read('Morgen um 10 Uhr Zahnarzt, am Mittwoch um 18 Uhr Kino')).toEqual([
    'Morgen um 10 Uhr → 2026-12-22 10:00',
    'am Mittwoch um 18 Uhr → 2026-12-23 18:00',
  ]);
});
