import { senderDisplayName } from '#lib/personas/persona.js';
import * as v from 'valibot';
import { PrivateBook } from './private-book.svelte.js';
import type { TimelineItemView } from '#src/generated/protocol';

const text = v.string();
const flag = v.boolean();
const ref = {
  room: text,
  event: text,
  at: v.number(),
  text,
  author: text,
};
const attachment = v.object({ name: text, mime: text });
const folder = v.object({ type: v.literal('folder'), name: text, created: v.number() });
const clip = v.object({
  type: v.literal('clip'),
  folder: text,
  ...ref,
  files: v.array(attachment),
});
const link = v.object({
  type: v.literal('calendar'),
  folder: text,
  room: text,
  uid: text,
  title: text,
});
const library = v.variant('type', [folder, clip, link]);
export const lanes = ['reply', 'waiting', 'question', 'promise', 'next'] as const;
const task = v.object({ type: v.literal('task'), ...ref, lane: v.picklist(lanes), note: text });
const time = v.pipe(text, v.regex(/^([01]\d|2[0-3]):[0-5]\d$/));
const quiet = v.object({
  type: v.literal('quiet'),
  name: text,
  days: v.array(v.number()),
  from: time,
  until: time,
  allowed: v.array(text),
  muted: v.array(text),
  networks: v.array(text),
  calls: flag,
  repeat: flag,
  direct: flag,
  mentions: flag,
  scheduled: flag,
  hide: flag,
});
const guard = v.object({ type: v.literal('guard'), group: flag, address: flag, attachment: flag });
const organizer = v.variant('type', [
  task,
  quiet,
  guard,
  v.object({ type: v.literal('focus'), id: text, until: v.number() }),
  v.object({ type: v.literal('dismissed'), at: v.number() }),
  v.object({ type: v.literal('stats'), rooms: v.array(text) }),
]);
const style = v.object({
  color: v.pipe(text, v.regex(/^#[a-fA-F0-9]{6}$/)),
  shape: v.picklist(['default', 'round', 'square', 'leaf']),
  backdrop: v.picklist(['default', 'aurora', 'dots', 'waves']),
  animate: flag,
  chime: v.picklist(['default', 'bell', 'lightbulb', 'cat', 'silent']),
});
export type Style = v.InferOutput<typeof style>;
export type Clip = v.InferOutput<typeof clip>;
export type Task = v.InferOutput<typeof task>;
export type Quiet = v.InferOutput<typeof quiet>;
export type Guard = v.InferOutput<typeof guard>;
export type Lane = Task['lane'];
export const collections = new PrivateBook<v.InferOutput<typeof library>>(
  'collections',
  (x): x is v.InferOutput<typeof library> => v.is(library, x),
  (v) => (v.type === 'folder' ? undefined : v.folder)
);
export const agenda = new PrivateBook<v.InferOutput<typeof organizer>>(
  'organizer',
  (x): x is v.InferOutput<typeof organizer> => v.is(organizer, x)
);
export const styles = new PrivateBook<Style>('styles', (x): x is Style => v.is(style, x));
const books = [collections, agenda, styles];
export const privateDocuments = books.map((book) => book.document);
export const saveDialog = $state<{ target: Omit<Clip, 'folder'> | null; own: boolean }>({
  target: null,
  own: false,
});

export function useOrganizer(user: string | null) {
  if (user !== agenda.owner) saveDialog.target = null;
  for (const book of books) book.use(user);
}
export function folders() {
  return collections
    .entries()
    .flatMap(({ id, value }) => (value.type === 'folder' ? [{ ...value, id }] : []))
    .sort((a, b) => a.created - b.created);
}
export function tasks() {
  return agenda
    .entries()
    .flatMap(({ id, value }) => (value.type === 'task' ? [{ ...value, id }] : []))
    .sort((a, b) => b.at - a.at);
}
export function guards(): Guard {
  const saved = agenda.get('guard');
  return saved?.type === 'guard'
    ? saved
    : { type: 'guard', group: false, address: false, attachment: false };
}
export function collectMessage(item: TimelineItemView, room: string, event: string, body: string) {
  const c = item.content;
  const files = (c.kind === 'gallery' ? c.items : [c]).flatMap((file) =>
    'source' in file && 'filename' in file
      ? [{ name: file.filename, mime: file.mime ?? 'application/octet-stream' }]
      : []
  );
  saveDialog.own = item.is_own;
  saveDialog.target = {
    type: 'clip',
    room,
    event,
    at: item.timestamp,
    author: senderDisplayName(item) ?? '',
    text: (c.kind === 'location'
      ? body + ' ' + c.geo_uri
      : c.kind === 'poll'
        ? c.poll.question
        : body || files[0]?.name || c.kind
    ).slice(0, 2000),
    files,
  };
}
export function taskKey(event: string) {
  return 'task:' + event;
}
export function clipKey(folder: string, event: string) {
  return 'clip:' + folder + ':' + event;
}

export function readStyle(source: string): Style | null {
  try {
    const result = v.safeParse(style, JSON.parse(source));
    return result.success ? result.output : null;
  } catch {
    return null;
  }
}
