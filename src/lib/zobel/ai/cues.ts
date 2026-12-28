import { sentences } from '../recap/summary';

/** UTF-16 offset in the transcript, time in milliseconds in the original audio. */
export type Cue = [number, number];
export interface Passage {
  text: string;
  ms: number;
  estimated: boolean;
}

export function validCues(value: unknown, text: string): value is Cue[] {
  if (!Array.isArray(value) || !value.length || value.length > 4096) return false;
  let previousOffset = -1;
  let previousTime = 0;
  for (const cue of value) {
    if (!Array.isArray(cue) || cue.length !== 2) return false;
    const offset: unknown = cue[0];
    const time: unknown = cue[1];
    if (
      typeof offset !== 'number' ||
      typeof time !== 'number' ||
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(time) ||
      offset >= text.length ||
      (previousOffset < 0 ? offset !== 0 : offset <= previousOffset) ||
      time < previousTime ||
      time >= 86_400_000
    )
      return false;
    previousOffset = offset;
    previousTime = time;
  }
  return true;
}

/** Other engines and older transcripts have no timing. Only then estimate by text length. */
export function passages(text: string, cues: Cue[] | undefined, durationMs: number): Passage[] {
  if (!text.trim()) return [];
  const exact = validCues(cues, text);
  const boundaries: Cue[] = exact ? cues : [[0, 0]];
  return boundaries.flatMap(([offset, start], index) => {
    const next = boundaries.at(index + 1);
    const body = text.slice(offset, next?.[0]);
    const length = Math.max(0, (next?.[1] ?? durationMs) - start);
    // Split unpunctuated speech into short, quotable chunks too.
    const parts = sentences(body).flatMap((sentence) => {
      if (sentence.length <= 240) return [sentence];
      return sentence.match(/.{1,190}(?:\s+|$)|\S+/gu) ?? [sentence];
    });
    let cursor = 0;
    return parts.map((part, i) => {
      const pos = body.indexOf(part, cursor);
      cursor = pos + part.length;
      const delta = i === 0 ? 0 : Math.round((length * pos) / body.length);
      return { text: part.trim(), ms: start + delta, estimated: !exact || i > 0 };
    });
  });
}
