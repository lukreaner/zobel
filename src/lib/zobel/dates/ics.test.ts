import { expect, test } from 'vitest';

import { appointmentOf, icsFile, titleFrom } from './ics';

const at = new Date(2026, 11, 22, 15, 0).getTime();
const found = { index: 0, length: 1, at, end: null, allDay: false };

test('a time lasts an hour unless the message says until when', () => {
  expect(appointmentOf(found, 'a', '').end - at).toBe(3_600_000);
  expect(appointmentOf({ ...found, end: at + 60_000 }, 'a', '').end - at).toBe(60_000);
});

test('the file is one every calendar reads', () => {
  const file = icsFile(appointmentOf(found, 'Kino, 2; Karten', 'Lena:\nbis dann'), 'id', at);
  expect(file).toContain(
    `DTSTART:${new Date(at).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`
  );
  expect(file).toContain('SUMMARY:Kino\\, 2\\; Karten');
  expect(file).toContain('DESCRIPTION:Lena:\\nbis dann');
  expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
  const long = icsFile(appointmentOf(found, 'ä'.repeat(100), ''), 'id', at);
  for (const line of long.split('\r\n')) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  }
  expect(long.replaceAll('\r\n ', '')).toContain('ä'.repeat(100));
});

test('a day without a time ends with the day', () => {
  const day = new Date(2026, 11, 24).getTime();
  const file = icsFile(appointmentOf({ ...found, at: day, allDay: true }, 'Heiligabend', ''), 'id');
  expect(file).toContain('DTSTART;VALUE=DATE:20261224');
  expect(file).toContain('DTEND;VALUE=DATE:20261225');
});

test('the title is the first line, cut short', () => {
  expect(titleFrom('  Kino morgen?\nOder nicht', 'x')).toBe('Kino morgen?');
  expect(titleFrom('', 'x')).toBe('x');
  expect(titleFrom('a'.repeat(200), 'x')).toHaveLength(80);
});
