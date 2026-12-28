// Offer an editable query. Never reinterpret explicit operators, exclusions or exact phrases.
const kinds = [
  ['image', /\b(?:fotos?|bild(?:er)?|images?|pictures?|photos?)\b/iu],
  ['video', /\bvideos?\b/iu],
  ['audio', /\b(?:sprachnachricht(?:en)?|audios?|voice (?:messages?|notes?))\b/iu],
  ['file', /\b(?:datei(?:en)?|dokumente?|documents?|files?)\b/iu],
  ['pdf', /\bpdfs?\b/iu],
  ['link', /\blinks?\b/iu],
  ['poll', /\b(?:umfrage[n]?|polls?)\b/iu],
  ['location', /\b(?:standorte?|locations?|orte?|places?)\b/iu],
] as const;

const pad = (n: number) => String(n).padStart(2, '0');
const day = (date: Date) =>
  [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');

function dates(now: Date) {
  const year = now.getFullYear(),
    month = now.getMonth();
  const yesterday = new Date(year, month, now.getDate() - 1);
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  const previous = new Date(year, month - 1, 1);
  const summer = month >= 8 ? year : year - 1;
  return [
    [
      /\b(?:vorgestern|day before yesterday)\b/iu,
      'on:' + day(new Date(year, month, now.getDate() - 2)),
    ],
    [/\b(?:gestern|yesterday)\b/iu, 'on:' + day(yesterday)],
    [/\b(?:heute|today)\b/iu, 'on:' + day(now)],
    [
      /\b(?:letzte[rn]? woche|last week)\b/iu,
      'after:' +
        day(new Date(year, month, monday - 7)) +
        ' before:' +
        day(new Date(year, month, monday)),
    ],
    [/\b(?:letzte[rn]? monat|last month)\b/iu, 'during:' + day(previous).slice(0, 7)],
    [/\b(?:diese[nmr] monat|this month)\b/iu, 'during:' + day(now).slice(0, 7)],
    [/\b(?:dieses jahr|this year)\b/iu, 'during:' + year],
    [/\b(?:letztes jahr|last year)\b/iu, 'during:' + (year - 1)],
    [
      /\b(?:letzten sommer|last summer)\b/iu,
      'after:' + summer + '-06-01 before:' + summer + '-09-01',
    ],
  ] as const;
}

const months = [
  'januar january',
  'februar february',
  'märz maerz march',
  'april',
  'mai may',
  'juni june',
  'juli july',
  'august',
  'september',
  'oktober october',
  'november',
  'dezember december',
];

function calendarPeriod(text: string) {
  const date = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/u.exec(text);
  if (date) {
    const token = date[3] + '-' + pad(Number(date[2])) + '-' + pad(Number(date[1]));
    const local = new Date(Number(date[3]), Number(date[2]) - 1, Number(date[1]));
    if (day(local) === token) return { match: date[0], filter: 'on:' + token };
  }
  const period = /\b(\p{L}+)\s+(20\d\d)\b/iu.exec(text);
  if (!period) return;
  const month = months.findIndex((names) => names.split(' ').includes(period[1].toLowerCase()));
  if (month >= 0) return { match: period[0], filter: 'during:' + period[2] + '-' + pad(month + 1) };
  if (/^(?:jahr|year|in)$/iu.test(period[1]))
    return { match: period[0], filter: 'during:' + period[2] };
}

export function naturalSearch(
  draft: string,
  now = new Date(),
  self: string | null = null,
  rooms: readonly { name: string | null; joined: boolean }[] = []
): string | null {
  if (!draft || draft.length > 300 || /[":]|(?:^|\s)-/u.test(draft)) return null;
  let text = draft
    .trim()
    .replace(/[?.!]$/u, '')
    .replace(/^(?:zeige?|such[e]?|finde?) mir +/iu, '');
  const filters: string[] = [];
  const chat = /\b(?:im (?:chat|raum)|in der gruppe|in (?:the )?(?:chat|room|group))\s+/iu.exec(
    text
  );
  if (chat) {
    const start = chat.index + chat[0].length;
    const rest = text.slice(start).toLowerCase();
    const names = rooms
      .flatMap(({ name, joined }) =>
        joined &&
        name &&
        !name.includes('"') &&
        rest.startsWith(name.toLowerCase()) &&
        (!rest[name.length] || /[\s,]/u.test(rest[name.length]))
          ? [name]
          : []
      )
      .sort((a, b) => b.length - a.length);
    if (names.length && names[0] !== names[1]) {
      filters.push('in:"' + names[0] + '"');
      text = text.slice(0, chat.index) + text.slice(start + names[0].length);
    }
  }
  const period = calendarPeriod(text);
  if (period) {
    filters.push(period.filter);
    text = text.replace(period.match, ' ');
  }
  for (const [pattern, token] of dates(now)) {
    if (!pattern.test(text)) continue;
    filters.push(token);
    text = text.replace(pattern, ' ');
    break;
  }
  for (const [kind, pattern] of kinds) {
    if (!pattern.test(text)) continue;
    filters.push('has:' + kind);
    text = text.replace(pattern, ' ');
    break;
  }
  const who = /\b(?:von|from|mir)\s+(@?[\p{L}\p{N}_.-]+)(?:\s|$)/iu;
  const name = who.exec(text)?.[1];
  if (name && !/^(?:meiner|meinem|einem|unserem|der|den|my|a|the|our)$/iu.test(name)) {
    filters.push('from:' + (self && /^(?:mir|me)$/iu.test(name) ? self : name));
    text = text.replace(who, ' ');
  }
  if (!filters.length) return null;
  text = text
    .replace(
      /\b(?:zeige?|finde?|such[e]?|mir|alle|wo|was|wie|nochmal|das|der|die|dem|den|aus|im|am|vom|in|mit|zum|von|über|geschickt|gesendet|empfohlen|hat|nachrichten?|show|me|all|messages?|with|about|of|the|sent|please)\b/giu,
      ' '
    )
    .replace(/\bhieß(?=\s|$)/giu, ' ')
    .replace(/[,\s]+/gu, ' ')
    .trim();
  return [...filters, text].join(' ').trim();
}
