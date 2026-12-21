/**
 * Finds the times people write in messages, in German and English: "morgen um 15 Uhr", "Fr 18:30",
 * "am 24.12.", "in zwei Stunden", "tomorrow at 3pm". What is found can be tapped to be reminded or
 * to put it in a calendar, so a wrong hit is worse than a missed one: a day alone ("morgen") or a
 * time alone without a word for it ("15:30") is left as it is, and so is what has passed.
 */

export interface FoundDate {
  /** Where it stands in the text. */
  index: number;
  length: number;
  at: number;
  end: number | null;
  /** A day without a time. */
  allDay: boolean;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Anything a date could begin with: most messages have none, and cost no more than this. */
const WORTH_A_LOOK =
  /\d|heute|morgen|abend|mittag|nacht|tomorrow|today|tonight|noon|midnight|morning|evening|halb|viertel|\bin (?:eine[rmn]?|zwei|drei|vier|fünf|an?|one|two|three|half)\b/i;

/** Told of the past: "um 8 Uhr war ich da" is no appointment this evening. */
const PAST =
  /(?<!\p{L})(?:war|waren|wars|hatte|hatten|gestern|vorhin|was|were|had|yesterday)(?!\p{L})/iu;

const WEEKDAYS: Record<string, number> = {
  sonntag: 0,
  so: 0,
  sunday: 0,
  sun: 0,
  montag: 1,
  mo: 1,
  monday: 1,
  mon: 1,
  dienstag: 2,
  di: 2,
  tuesday: 2,
  tue: 2,
  tues: 2,
  mittwoch: 3,
  mi: 3,
  wednesday: 3,
  wed: 3,
  donnerstag: 4,
  do: 4,
  thursday: 4,
  thu: 4,
  thurs: 4,
  freitag: 5,
  fr: 5,
  friday: 5,
  fri: 5,
  samstag: 6,
  sonnabend: 6,
  sa: 6,
  saturday: 6,
  sat: 6,
};

const MONTHS: Record<string, number> = {
  januar: 0,
  jänner: 0,
  january: 0,
  jan: 0,
  februar: 1,
  february: 1,
  feb: 1,
  märz: 2,
  march: 2,
  mär: 2,
  mar: 2,
  april: 3,
  apr: 3,
  mai: 4,
  may: 4,
  juni: 5,
  june: 5,
  jun: 5,
  juli: 6,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sept: 8,
  sep: 8,
  oktober: 9,
  october: 9,
  okt: 9,
  oct: 9,
  november: 10,
  nov: 10,
  dezember: 11,
  december: 11,
  dez: 11,
  dec: 11,
};

const NUMBERS: Record<string, number> = {
  ein: 1,
  eine: 1,
  einer: 1,
  einem: 1,
  einen: 1,
  a: 1,
  an: 1,
  one: 1,
  zwei: 2,
  two: 2,
  drei: 3,
  three: 3,
  vier: 4,
  four: 4,
  fünf: 5,
  five: 5,
  sechs: 6,
  six: 6,
  sieben: 7,
  seven: 7,
  acht: 8,
  eight: 8,
  neun: 9,
  nine: 9,
  zehn: 10,
  ten: 10,
  elf: 11,
  eleven: 11,
  zwölf: 12,
  twelve: 12,
};

/** A part of the day: when it begins, and the hours from which a time in it counts. */
const PARTS: Record<string, { hour: number; late: boolean }> = {
  früh: { hour: 8, late: false },
  morgen: { hour: 8, late: false },
  morgens: { hour: 8, late: false },
  vormittag: { hour: 10, late: false },
  vormittags: { hour: 10, late: false },
  mittag: { hour: 12, late: true },
  mittags: { hour: 12, late: true },
  nachmittag: { hour: 15, late: true },
  nachmittags: { hour: 15, late: true },
  abend: { hour: 19, late: true },
  abends: { hour: 19, late: true },
  nacht: { hour: 22, late: true },
  morning: { hour: 8, late: false },
  noon: { hour: 12, late: true },
  afternoon: { hour: 15, late: true },
  evening: { hour: 19, late: true },
  night: { hour: 21, late: true },
};

const keys = (table: Record<string, unknown>): string =>
  Object.keys(table)
    .sort((a, b) => b.length - a.length)
    .join('|');

const LONG_WEEKDAYS = keys(
  Object.fromEntries(Object.entries(WEEKDAYS).filter(([name]) => name.length > 3))
);
const PART = keys(PARTS);
const NUMBER = keys(NUMBERS);

// Two-letter German weekdays only count with a dot, a comma or a date or time right after them
// ("So" and "Do" are words of their own).
const WEEKDAY = `(?:${LONG_WEEKDAYS})|(?:${keys(WEEKDAYS)})(?=\\.?,?\\s+(?:der\\s+|den\\s+|um\\s+|at\\s+|ab\\s+)?\\d)`;
const DATE = [
  '(?<iso>\\d{4}-\\d{2}-\\d{2})',
  '(?<dmDay>\\d{1,2})\\.\\s?(?<dmMonth>\\d{1,2})\\.(?:\\s?(?<dmYear>\\d{4}|\\d{2})(?!\\d|[:.]\\d))?',
  `(?<nDay>\\d{1,2})(?:\\.|st|nd|rd|th)?\\s(?:of\\s)?(?<nMonth>${keys(MONTHS)})\\b\\.?(?:,?\\s(?<nYear>\\d{4}))?`,
  `(?<mMonth>${keys(MONTHS)})\\.?\\s(?<mDay>\\d{1,2})(?:st|nd|rd|th)?(?!\\d|[:.]\\d|\\s?(?:uhr|am|pm))(?:,?\\s(?<mYear>\\d{4}))?`,
].join('|');
const DAY_WORD = `(?<rel>übermorgen|heute|morgen|day after tomorrow|today|tomorrow|tonight)(?:\\s(?<relPart>${PART})\\b)?`;
const WEEK = `(?:(?:am|an diesem|diesen|on|this|den)\\s)?(?<next>(?:nächste[nr]?|kommende[nr]?|next)\\s)?(?<weekday>${WEEKDAY})(?<weekPart>${PART})?\\.?(?:\\s(?<weekPart2>${PART})\\b)?`;
const DAYS = `(?:(?:${WEEK}),?\\s(?:(?:der|den|dem|the)\\s)?)?(?:(?:am|den|dem|der|on|the)\\s)?(?:${DATE})|${DAY_WORD}|${WEEK.replace(/\?<(\w+)>/g, '?<$1B>')}`;
const CLOCK = (n: string): string => `(?:(?<h${n}>[01]?\\d|2[0-4])(?:[:.](?<m${n}>[0-5]\\d))?)`;
const TIME = [
  `(?<say>(?:gegen|um|ab|so gegen|so um|at|from|around|by|von|zwischen|between)\\s)?${CLOCK('1')}(?:\\s?(?<ap0>am|pm|a\\.m\\.|p\\.m\\.))?(?:\\s?(?:-|–|bis|to|till|until|und|and)\\s?${CLOCK('2')})?(?:\\s?(?<uhr>uhr|h)\\b|\\s?(?<ap>am|pm|a\\.m\\.|p\\.m\\.)(?![a-z]))?(?:\\s(?<uhrMin>[0-5]\\d)\\b(?!\\.|:))?`,
  `(?:(?:um|gegen|at)\\s)?(?<frac>halb|viertel vor|viertel nach|half past|quarter past|quarter to)\\s(?<fracHour>\\d{1,2}|${NUMBER})`,
  '(?:(?:at|um)\\s)?(?<word>noon|midnight|mitternacht)',
].join('|');
const RELATIVE = `in\\s(?:(?<half>einer halben|half an)|(?:ca\\.?\\s|etwa\\s|about\\s)?(?<count>\\d{1,3}|${NUMBER}))\\s(?<unit>minuten?|min|stunden?|std|tage?n?|wochen?|minutes?|mins?|hours?|hrs?|days?|weeks?)\\b`;

const LEFT = '(?<![\\p{L}\\p{N}.:/\\-])';
const RIGHT = '(?![\\p{L}\\p{N}/]|[:.\\-]\\d|\\s?(?:€|%|°|km|kg|gb|mb|euro)(?![\\p{L}]))';
const relativePattern = new RegExp(`${LEFT}(?:${RELATIVE})${RIGHT}`, 'giu');
const dayPattern = new RegExp(`${LEFT}(?:${DAYS})(?![\\p{L}\\p{N}])`, 'giu');
/** A time right after a day, or a day right after a time. */
const timeAfter = new RegExp(`^(?:,?\\s(?:${TIME})|,?\\s?@\\s?(?:${TIME}))${RIGHT}`, 'iu');
const timePattern = new RegExp(`${LEFT}(?:${TIME})${RIGHT}`, 'giu');

type Groups = Record<string, string | undefined>;

interface Clock {
  hour: number;
  minute: number;
  end: { hour: number; minute: number } | null;
  /** Says by itself that it is a time: "Uhr", "pm", "um", "15:30" after a day. */
  sure: boolean;
  /** 24-hour notation or am/pm: not to be moved to the afternoon. */
  fixed: boolean;
}

function numberOf(text: string): number {
  return NUMBERS[text.toLowerCase()] ?? Number(text);
}

function readClock(groups: Groups): Clock | null {
  if (groups.word) {
    const midnight = groups.word.toLowerCase() !== 'noon';
    return { hour: midnight ? 24 : 12, minute: 0, end: null, sure: true, fixed: true };
  }
  if (groups.frac && groups.fracHour) {
    const hour = numberOf(groups.fracHour);
    if (hour > 24) return null;
    const kind = groups.frac.toLowerCase();
    // "Halb vier" is half past three.
    const [base, minute] =
      kind === 'halb'
        ? [hour - 1, 30]
        : kind === 'half past'
          ? [hour, 30]
          : kind === 'viertel vor' || kind === 'quarter to'
            ? [hour - 1, 45]
            : [hour, 15];
    return { hour: base, minute, end: null, sure: true, fixed: hour > 12 };
  }
  if (!groups.h1) return null;
  const half = (groups.ap ?? groups.ap0)?.toLowerCase().replaceAll('.', '');
  const shift = (hour: number): number =>
    half === 'pm' && hour < 12 ? hour + 12 : half === 'am' && hour === 12 ? 0 : hour;
  if (half && Number(groups.h1) > 12) return null;
  const hour = shift(Number(groups.h1));
  const minute = Number(groups.m1 ?? (groups.uhr ? groups.uhrMin : undefined) ?? 0);
  const end = groups.h2 ? { hour: shift(Number(groups.h2)), minute: Number(groups.m2 ?? 0) } : null;
  return {
    hour,
    minute,
    end,
    sure: Boolean(groups.say ?? groups.uhr ?? half),
    fixed: Boolean(half) || hour > 12 || /^0\d/.test(groups.h1),
  };
}

function dayOf(base: number, ahead: number): Date {
  const day = new Date(base);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + ahead);
  return day;
}

interface Day {
  start: Date;
  part: { hour: number; late: boolean } | null;
  /** Written as a date of the calendar, which stands on its own. */
  exact: boolean;
}

function calendarDay(year: number | null, month: number, day: number, sent: number): Date | null {
  const now = new Date(sent);
  const full = year === null ? now.getFullYear() : year < 100 ? 2000 + year : year;
  const date = new Date(full, month, day);
  if (date.getMonth() !== month || date.getDate() !== day) return null;
  // Without a year the next one is meant: "am 3.1." written in December.
  if (year === null && date.getTime() < dayOf(sent, -30).getTime()) date.setFullYear(full + 1);
  return date;
}

function readDay(groups: Groups, sent: number): Day | null {
  const part = (name: string | undefined) => (name ? (PARTS[name.toLowerCase()] ?? null) : null);
  if (groups.rel) {
    const word = groups.rel.toLowerCase();
    const ahead =
      word === 'übermorgen' || word === 'day after tomorrow'
        ? 2
        : word === 'morgen' || word === 'tomorrow'
          ? 1
          : 0;
    return {
      start: dayOf(sent, ahead),
      part: word === 'tonight' ? PARTS.evening : part(groups.relPart),
      exact: false,
    };
  }
  const year = (text: string | undefined) => (text ? Number(text) : null);
  let date: Date | null;
  if (groups.iso) {
    const [y, m, d] = groups.iso.split('-').map(Number);
    date = calendarDay(y, m - 1, d, sent);
  } else if (groups.dmDay && groups.dmMonth) {
    date = calendarDay(year(groups.dmYear), Number(groups.dmMonth) - 1, Number(groups.dmDay), sent);
  } else if (groups.nDay && groups.nMonth) {
    date = calendarDay(
      year(groups.nYear),
      MONTHS[groups.nMonth.toLowerCase()],
      Number(groups.nDay),
      sent
    );
  } else if (groups.mDay && groups.mMonth) {
    date = calendarDay(
      year(groups.mYear),
      MONTHS[groups.mMonth.toLowerCase()],
      Number(groups.mDay),
      sent
    );
  } else {
    const weekday = groups.weekdayB;
    if (!weekday) return null;
    const target = WEEKDAYS[weekday.toLowerCase()];
    const today = new Date(sent).getDay();
    let ahead = (target - today + 7) % 7;
    if (ahead === 0 && groups.nextB) ahead = 7;
    return {
      start: dayOf(sent, ahead),
      part: part(groups.weekPartB ?? groups.weekPart2B),
      exact: false,
    };
  }
  return date && { start: date, part: null, exact: true };
}

function at(day: Date, hour: number, minute: number): number {
  const date = new Date(day);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

/** "Um 3" is in the afternoon unless something says otherwise; "abends um 8" is at 20:00. */
function hourOf(clock: Clock, part: Day['part']): number {
  if (clock.fixed || clock.hour >= 12) return clock.hour;
  if (part) return part.late ? clock.hour + 12 : clock.hour;
  return clock.hour >= 1 && clock.hour <= 6 ? clock.hour + 12 : clock.hour;
}

function together(day: Day, clock: Clock): { at: number; end: number | null } {
  const hour = hourOf(clock, day.part);
  const start = at(day.start, hour, clock.minute);
  if (!clock.end) return { at: start, end: null };
  let endHour = clock.end.hour;
  if (endHour < hour && endHour + 12 > hour && endHour <= 12) endHour += 12;
  let end = at(day.start, endHour, clock.end.minute);
  if (end <= start) end += DAY;
  return { at: start, end: end - start > DAY ? null : end };
}

const UNITS: [RegExp, number][] = [
  [/^min/i, MINUTE],
  [/^(?:st|h)/i, HOUR],
  [/^(?:tag|day)/i, DAY],
  [/^w/i, 7 * DAY],
];

/** "Guten Morgen" and "jeden Morgen" are no tomorrow, "bis morgen" is one. */
const NOT_A_DAY = /(?:guten|schönen|jeden|am|gestern|good|every|bis)\s$/i;

/** The times in a message, in the order they stand, that were still ahead when it was sent. */
export function findDates(text: string, sent: number): FoundDate[] {
  if (text.length > 20_000 || !WORTH_A_LOOK.test(text)) return [];
  const found: FoundDate[] = [];
  const taken = (index: number, length: number): boolean =>
    found.some((other) => index < other.index + other.length && other.index < index + length);
  const add = (date: FoundDate): void => {
    if (date.at > sent && !taken(date.index, date.length)) found.push(date);
  };

  const past = PAST.test(text);
  /** "Heute um 8", written in the afternoon, is at 20:00. */
  const later = (time: { at: number; end: number | null }): typeof time => {
    const hour = new Date(time.at).getHours();
    if (time.at > sent || past || hour < 7 || hour > 9 || time.at + 12 * HOUR <= sent) return time;
    return { at: time.at + 12 * HOUR, end: time.end === null ? null : time.end + 12 * HOUR };
  };

  for (const match of text.matchAll(relativePattern)) {
    const groups = match.groups as Groups;
    const unit = UNITS.find(([pattern]) => pattern.test(groups.unit ?? ''))?.[1];
    if (!unit) continue;
    const count = groups.half ? 0.5 : numberOf(groups.count ?? '');
    const time = Math.round((sent + count * unit) / MINUTE) * MINUTE;
    // Days ahead without a time are a day, not this minute of it.
    const allDay = unit >= DAY;
    add({
      index: match.index,
      length: match[0].length,
      at: allDay ? dayOf(sent, (count * unit) / DAY).getTime() : time,
      end: null,
      allDay,
    });
  }

  for (const match of text.matchAll(dayPattern)) {
    const groups = match.groups as Groups;
    const day = readDay(groups, sent);
    if (!day) continue;
    let { index } = match;
    let length = match[0].length;
    if (/^morgen$/i.test(match[0]) && NOT_A_DAY.test(text.slice(0, index))) continue;

    let clock: Clock | null = null;
    const after = timeAfter.exec(text.slice(index + length));
    if (after) {
      const read = readClock(after.groups as Groups);
      const digits = after.groups?.m1 !== undefined;
      if (read && (read.sure || digits)) {
        clock = read;
        length += after[0].length;
      }
    }
    // "um 15 Uhr am Freitag", "at 3pm tomorrow"
    if (!clock) {
      const before = text.slice(0, index);
      for (const time of before.matchAll(timePattern)) {
        const read = readClock(time.groups as Groups);
        const gap = before.slice(time.index + time[0].length);
        if (read?.sure && /^,?\s$/.test(gap) && !taken(time.index, time[0].length)) {
          clock = read;
          length += index - time.index;
          index = time.index;
        }
      }
    }
    if (clock) {
      const time = together(day, clock);
      const today = day.start.getTime() === dayOf(sent, 0).getTime() && !day.part && !clock.fixed;
      add({ index, length, ...(today ? later(time) : time), allDay: false });
    } else if (day.part) {
      add({ index, length, at: at(day.start, day.part.hour, 0), end: null, allDay: false });
    } else if (day.exact) add({ index, length, at: day.start.getTime(), end: null, allDay: true });
  }

  // A time without a day is today, if it is still to come.
  for (const match of text.matchAll(timePattern)) {
    if (taken(match.index, match[0].length)) continue;
    const groups = match.groups as Groups;
    const clock = readClock(groups);
    if (!clock?.sure) continue;
    // "um 3" alone may be anything; "um 3 Uhr", "um 15:30" and "3pm" are times.
    if (groups.h1 && !groups.uhr && !groups.m1 && !(groups.ap ?? groups.ap0)) continue;
    const today: Day = { start: dayOf(sent, 0), part: null, exact: false };
    const time = clock.fixed ? together(today, clock) : later(together(today, clock));
    add({ index: match.index, length: match[0].length, ...time, allDay: false });
  }
  return found.sort((a, b) => a.index - b.index);
}
