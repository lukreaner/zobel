import { senderDisplayName } from '#lib/personas/persona.js';
import type { SearchHitView, TimelineItemView } from '#src/generated/protocol';

export type Highlight =
  | 'mention'
  | 'change'
  | 'question'
  | 'plan'
  | 'poll'
  | 'voice'
  | 'media'
  | 'message';
export interface Line {
  id: string;
  sender: string;
  at: number;
  text: string;
  kind: Highlight;
  mediaCount?: number;
}

const CHANGE =
  /(?:^|[^\p{L}])(?:verschoben|verlegt|abgesagt|ausfall|geändert|änderung|stattdessen|fällt aus|postponed|cancelled|canceled|moved|rescheduled|instead)\b/iu;
const PLAN =
  /\b(?:vereinbart|treffpunkt|gebucht|reserviert|beschlossen|zugesagt|morgen|heute|uhr|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|decided|booked|meet|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}:\d{2})\b/iu;
const TRIVIAL =
  /^(?:ok(?:ay)?|danke|ja|nein|klar|super|genau|hallo|hey|lol|hi|yes|no|thx|thanks?|great|sure|yep)[\p{P}\s]*$/iu;
const COMMON = new Set(
  'das der die des den dem ist eine ein und oder von noch für wie mit auch bei zur wir ich du sie uns dir mich nicht kann sind wird das haben dass dann aber habe sein sich mehr euch den mal bitte auf zum aus nur mir nach what the for are you can this with then that but have was and not just here from there will when has our your'.split(
    ' '
  )
);

export function highlight(text: string): Highlight {
  if (/[?？]/u.test(text)) return 'question';
  if (CHANGE.test(text)) return 'change';
  if (PLAN.test(text)) return 'plan';
  return 'message';
}

export function sentences(text: string): string[] {
  return text
    .trim()
    .split(/(?:[\r\n]+|(?<=[.!?。！？])\s+)/u)
    .map((part) => part.trim())
    .filter(Boolean);
}

function words(text: string): Set<string> {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return new Set(tokens.filter((word) => !COMMON.has(word)).slice(0, 60));
}

const PRIORITY: Record<Highlight, number> = {
  mention: 12,
  change: 8,
  poll: 6,
  plan: 4,
  question: 3,
  message: 0,
  voice: 0,
  media: 0,
};

/**
 * Extract rather than generate. Rank sentences by salient words, explicit mentions,
 * questions, arrangements and recency, then diversify against earlier picks. Quoted
 * text always occurs in the source and each result keeps its original event id.
 */
export function summarize(lines: readonly Line[], max = 6): Line[] {
  const frequency = new Map<string, number>();
  const candidates = lines.flatMap((line, index) => {
    const parts = sentences(line.text.slice(0, 4000));
    const text = parts.sort((a, b) => relevance(b) - relevance(a))[0];
    if (!text || TRIVIAL.test(text) || !/[\p{L}\p{N}]/u.test(text)) return [];
    const tokens = words(text);
    for (const word of tokens) frequency.set(word, (frequency.get(word) ?? 0) + 1);
    const kind = line.kind === 'message' ? highlight(text) : line.kind;
    const base =
      Math.max(PRIORITY[kind], PRIORITY[highlight(text)]) +
      Math.min(1, text.length / 60) +
      (index + 1) / lines.length;
    return [{ line: { ...line, text, kind }, tokens, base }];
  });
  const ranked = candidates.map(({ line, tokens, base }) => {
    let topical = 0;
    for (const word of tokens) {
      const n = frequency.get(word) ?? 1;
      if (n > 1) topical += Math.min(1, Math.log2(n) / 2);
    }
    return {
      line,
      tokens,
      score: base + Math.min(2, topical / Math.sqrt(Math.max(tokens.size, 1))),
    };
  });
  ranked.sort((a, b) => b.score - a.score);
  const picked: typeof ranked = [];
  for (const entry of ranked) {
    if (picked.length >= max) break;
    if (
      picked.some((other) => {
        if (other.line.text.toLowerCase() === entry.line.text.toLowerCase()) return true;
        if (entry.tokens.size < 3) return false;
        const common = [...entry.tokens].filter((word) => other.tokens.has(word)).length;
        return common / Math.max(entry.tokens.size, other.tokens.size) > 0.8;
      })
    )
      continue;
    picked.push(entry);
  }
  return picked.map(({ line }) => line).sort((a, b) => a.at - b.at);
}

function relevance(text: string): number {
  return PRIORITY[highlight(text)] + Math.min(1, text.length / 80) - (TRIVIAL.test(text) ? 2 : 0);
}

/** Order groups by urgency, keep the chronology inside each group. */
export function groupedHighlights(lines: readonly Line[]) {
  const order: Highlight[] = [
    'mention',
    'change',
    'poll',
    'plan',
    'question',
    'voice',
    'media',
    'message',
  ];
  const picks = summarize(lines);
  return order.flatMap((kind) => {
    const excerpts = picks
      .filter((line) => line.kind === kind)
      .map((line) => ({
        ...line,
        text: excerpt(line.text),
      }));
    return excerpts.length ? [{ kind, excerpts }] : [];
  });
}

/** Limit unpunctuated monologues too, retaining the phrase that won the ranking. */
function excerpt(text: string) {
  const max = 260;
  if (text.length <= max) return text;
  const anchor = CHANGE.exec(text)?.index ?? PLAN.exec(text)?.index ?? text.search(/[?？]/u);
  const from = Math.max(0, Math.min(text.length - max, anchor - 110));
  let start = from;
  while (start > 0 && start > from - 32 && !/\s/u.test(text[start - 1])) start--;
  let end = Math.min(text.length, from + max);
  while (end < text.length && end < from + max + 32 && !/\s/u.test(text[end])) end++;
  // Avoid splitting surrogate pairs in emoji and non-Latin scripts.
  if (start > 0 && text.charCodeAt(start) >= 0xdc00 && text.charCodeAt(start) <= 0xdfff) start--;
  if (text.charCodeAt(end) >= 0xdc00 && text.charCodeAt(end) <= 0xdfff) end++;
  return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

export function voiceSummary(parts: readonly string[]): Set<number> {
  const lines = parts.map((text, index) => ({
    id: String(index),
    at: index,
    text,
    kind: highlight(text),
    sender: '',
  }));
  return new Set(summarize(lines, Math.min(4, Math.ceil(parts.length / 3))).map((line) => line.at));
}

type TimelineEntry = Pick<
  TimelineItemView,
  | 'content'
  | 'event_id'
  | 'sender'
  | 'sender_name'
  | 'per_message_profile'
  | 'timestamp'
  | 'visibility'
  | 'redacted_on_ban'
  | 'is_own'
  | 'mention'
>;
type IndexedEntry = Pick<
  SearchHitView,
  'event_id' | 'room_id' | 'origin_server_ts' | 'sender' | 'body'
>;

export interface Batch {
  roomId: string;
  owner: string;
  marker: string | null;
  unread: number;
  items: readonly TimelineEntry[];
  hits: readonly IndexedEntry[];
  transcript: (id: string) => string | undefined;
  displayName: (sender: string) => string;
}

/** The SDK may insert a virtual divider rather than return a marker ID. */
export function dividerMarker(items: readonly Pick<TimelineEntry, 'event_id' | 'content'>[]) {
  const divider = items.findIndex((item) => item.content.kind === 'read_marker');
  for (let i = divider - 1; i >= 0; i--) {
    if (items[i].event_id) return items[i].event_id;
  }
  return null;
}

/** The live event is authoritative, including when a cached result has since been deleted. */
export function collectLines(batch: Batch) {
  const rows = new Map<string, Line>();
  const seen = new Set<string>();
  let since: number | undefined;
  const afterMarker = new Set<string>();
  let passedMarker = false;
  for (const item of batch.items) {
    const id = item.event_id;
    if (!id) continue;
    seen.add(id);
    if (passedMarker) afterMarker.add(id);
    if (id === batch.marker) {
      since = item.timestamp;
      passedMarker = true;
    }
    if (
      !item.sender ||
      item.is_own ||
      item.sender === batch.owner ||
      item.redacted_on_ban ||
      item.visibility !== 'always'
    )
      continue;
    const content = item.content;
    if ('html' in content && content.html?.includes('data-mx-spoiler')) continue;
    if ('spoiler' in content && content.spoiler !== null) continue;
    const row: Line = {
      id,
      sender: senderDisplayName(item) || batch.displayName(item.sender),
      at: item.timestamp,
      text: '',
      kind: 'message',
    };
    switch (content.kind) {
      case 'message':
        row.text = content.body;
        break;
      case 'poll':
        row.kind = 'poll';
        row.text = content.poll.question;
        break;
      case 'location':
      case 'live_location':
        row.text = content.body;
        row.kind = 'plan';
        break;
      case 'audio':
        row.kind = 'voice';
        row.text = batch.transcript(id) || content.caption || '';
        row.mediaCount = 1;
        break;
      case 'image':
      case 'video':
      case 'file':
        row.kind = 'media';
        row.text = content.caption || '';
        row.mediaCount = 1;
        break;
      case 'gallery':
        row.kind = 'media';
        row.text = content.body;
        row.mediaCount = content.items.length;
        break;
      default:
        continue;
    }
    if (item.mention === 'loud' || item.mention === 'silent') row.kind = 'mention';
    rows.set(id, row);
  }
  for (const hit of batch.hits) {
    if (hit.room_id !== batch.roomId || seen.has(hit.event_id)) continue;
    if (hit.event_id === batch.marker) since = hit.origin_server_ts;
    if (hit.sender === batch.owner) continue;
    const text = batch.transcript(hit.event_id);
    rows.set(hit.event_id, {
      id: hit.event_id,
      sender: batch.displayName(hit.sender),
      at: hit.origin_server_ts,
      text: text || hit.body,
      kind: text ? 'voice' : batch.owner && hit.body.includes(batch.owner) ? 'mention' : 'message',
    });
  }
  const lines = [...rows.values()].sort((a, b) => a.at - b.at);
  const boundary = since;
  const unread =
    boundary !== undefined
      ? lines.filter((line) =>
          seen.has(line.id) && passedMarker ? afterMarker.has(line.id) : line.at > boundary
        )
      : batch.unread
        ? lines.slice(-batch.unread)
        : [];
  return { lines, unread, approximate: boundary === undefined };
}
