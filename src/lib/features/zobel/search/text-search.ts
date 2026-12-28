import type { SearchFilter } from '#src/generated/protocol';
import type { Source } from '#lib/zobel/ai/ocr/catalogue.js';
import type { Records } from '#lib/zobel/ai/ocr/index.js';
import { matchesFilter } from '#lib/zobel/ai/vision/catalogue.js';
import { heard } from './transcript-search';

export function supportsText(filter: SearchFilter) {
  return (
    filter.mentions.length === 0 &&
    filter.not_mentions.length === 0 &&
    filter.pinned === null &&
    filter.in_thread === null &&
    filter.pattern === null &&
    filter.state_events !== true &&
    (!filter.has.length || filter.has.some((kind) => kind === 'file' || kind === 'image'))
  );
}

export function searchText(rows: Source[], records: Records, query: string, filter: SearchFilter) {
  if (!supportsText(filter)) return [];
  return rows.flatMap((row) => {
    const kind = row.content.kind;
    if (
      (filter.has.length && !filter.has.includes(kind)) ||
      filter.not_has.includes(kind) ||
      !matchesFilter(row, filter)
    )
      return [];
    const text = records.index.get(row.key)?.text;
    if (!text || !heard(text, query, filter)) return [];
    return [
      {
        key: row.key,
        room: row.room,
        event: row.event,
        time: row.time,
        filename: row.content.filename,
        kind,
        text,
      },
    ];
  });
}
