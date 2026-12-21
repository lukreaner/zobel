/** An appointment as an iCalendar file (RFC 5545), which every calendar opens. */
import type { FoundDate } from './find-dates.js';

const HOUR = 3_600_000;

export interface Appointment {
  title: string;
  description: string;
  start: number;
  end: number;
  allDay: boolean;
}

export function appointmentOf(date: FoundDate, title: string, description: string): Appointment {
  const start = date.at;
  if (!date.allDay) {
    return { title, description, start, end: date.end ?? start + HOUR, allDay: false };
  }
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return { title, description, start, end: next.getTime(), allDay: true };
}

const two = (value: number): string => String(value).padStart(2, '0');

function day(time: number): string {
  const at = new Date(time);
  return `${String(at.getFullYear())}${two(at.getMonth() + 1)}${two(at.getDate())}`;
}

function instant(time: number): string {
  return `${new Date(time).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

function escaped(text: string): string {
  return text.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
}

/** Lines are at most 75 bytes long; the rest goes on in the next, after a space. */
function folded(line: string): string {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let current = '';
  let bytes = 0;
  for (const letter of line) {
    const size = encoder.encode(letter).length;
    if (bytes + size > 74) {
      lines.push(current);
      current = '';
      bytes = 1;
    }
    current += letter;
    bytes += size;
  }
  return [...lines, current].join('\r\n ');
}

export function icsFile(appointment: Appointment, uid: string, now = Date.now()): string {
  const { start, end, allDay } = appointment;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Zobel//Zobel//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${instant(now)}`,
    allDay ? `DTSTART;VALUE=DATE:${day(start)}` : `DTSTART:${instant(start)}`,
    allDay ? `DTEND;VALUE=DATE:${day(end)}` : `DTEND:${instant(end)}`,
    `SUMMARY:${escaped(appointment.title)}`,
    `DESCRIPTION:${escaped(appointment.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(folded)
    .join('\r\n');
}

/** A title from the message: its first line, short enough for a calendar. */
export function titleFrom(text: string, fallback: string): string {
  const line = text.trim().split('\n', 1)[0].trim();
  if (line === '') return fallback;
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}
