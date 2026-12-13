import type { CoreClient } from '#lib/core/client.svelte.js';
import { isRecord } from '#lib/guards.js';
import {
  localTranscripts,
  mergeTranscripts,
  parseTranscripts,
  transcriptSync,
  watchTranscripts,
  type Transcript,
} from './transcripts.svelte.js';

export const TRANSCRIPT_EVENT = 'io.github.lukreaner.zobel.transcripts';
// Leave room for the encrypted envelope and base64 in one Matrix account-data event.
const MAX_BYTES = 40000;
type Entry = [string, Transcript];
type Snapshot = { owner: string; v: number; clearedAt: number; entries: Entry[] };

function shareable([id, value]: Entry): boolean {
  return (
    id.startsWith('$') &&
    id.length <= 512 &&
    value.text.trim().length > 0 &&
    ['whisper', 'api', 'system'].includes(value.engine) &&
    Number.isSafeInteger(value.at) &&
    value.at > 0 &&
    (value.language == null || typeof value.language === 'string')
  );
}

export function transcriptSnapshot(owner: string, local = localTranscripts()) {
  const snapshot: Snapshot = { owner, v: 1, clearedAt: local.clearedAt, entries: [] };
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(snapshot)).length;
  let limited = false;
  const rows = local.entries
    .filter(shareable)
    .sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : a > b ? 1 : 0));
  for (const [id, { text, language, engine, at }] of rows) {
    if (at <= local.clearedAt) continue;
    const entry: Entry = [id, { text, language: language ?? null, engine, at }];
    const size = encoder.encode(JSON.stringify(entry)).length + 1;
    if (bytes + size > MAX_BYTES) {
      limited = true;
      continue;
    }
    snapshot.entries.push(entry);
    bytes += size;
  }
  return { snapshot, limited };
}

function readSnapshot(owner: string, content: unknown): Snapshot {
  if (content === null) return { owner, v: 1, clearedAt: 0, entries: [] };
  if (
    !isRecord(content) ||
    content.owner !== owner ||
    content.v !== 1 ||
    typeof content.clearedAt !== 'number' ||
    !Number.isSafeInteger(content.clearedAt) ||
    content.clearedAt < 0 ||
    !Array.isArray(content.entries)
  )
    throw new Error('Invalid transcript data');
  const entries = parseTranscripts(JSON.stringify(content.entries)).filter(shareable);
  if (entries.length !== content.entries.length) throw new Error('Invalid transcript entries');
  return { owner, v: 1, clearedAt: content.clearedAt, entries };
}

/** Pull before writing, coalesce concurrent local changes and retry after losing the network. */
export function startTranscriptSync(core: CoreClient, owner: string): () => void {
  let stopped = false;
  let running = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const active = () =>
    !stopped &&
    transcriptSync.enabled &&
    core.session?.user_id === owner &&
    core.encryption?.account_data_key;

  function schedule(delay = 1200) {
    if (!active()) return;
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), delay);
  }
  async function sync() {
    if (!active()) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    transcriptSync.status = 'busy';
    try {
      const sealed = await core.rpc.account.sealedData({ event_type: TRANSCRIPT_EVENT });
      if (!active()) return;
      if (
        !sealed.can_seal ||
        sealed.state === 'locked' ||
        (sealed.state === 'plain' && sealed.content !== null)
      ) {
        transcriptSync.status = 'locked';
        return;
      }
      const remote = readSnapshot(owner, sealed.content);
      mergeTranscripts(remote.entries, remote.clearedAt);
      const { snapshot, limited } = transcriptSnapshot(owner);
      if (JSON.stringify(snapshot) !== JSON.stringify(transcriptSnapshot(owner, remote).snapshot)) {
        await core.rpc.account.setSealedData({ event_type: TRANSCRIPT_EVENT, content: snapshot });
      }
      if (active()) transcriptSync.status = limited ? 'limited' : 'idle';
    } catch {
      if (active()) {
        transcriptSync.status = 'error';
        schedule(60000);
      }
    } finally {
      running = false;
      if (again) {
        again = false;
        schedule();
      }
    }
  }
  const unwatch = watchTranscripts(() => schedule());
  const unsubscribe = core.subscribeEvents((event) => {
    if (event.type === 'account_data_changed' && event.event_type === TRANSCRIPT_EVENT)
      schedule(100);
  });
  void sync();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unwatch();
    unsubscribe();
  };
}
