import type { CoreClient } from '#lib/core/client.svelte.js';
import { isRecord } from '#lib/guards.js';
import {
  adoptTranscriptSyncLimit,
  confirmTranscriptSyncLimit,
  DEFAULT_SYNC_LIMIT,
  isSyncLimit,
  type SyncLimit,
  localTranscripts,
  mergeTranscripts,
  parseTranscripts,
  transcriptSync,
  watchTranscripts,
  type Transcript,
} from './transcripts.svelte.js';

export const TRANSCRIPT_EVENT = 'io.github.lukreaner.zobel.transcripts';
type Entry = [string, Transcript];
type Snapshot = {
  owner: string;
  v: number;
  clearedAt: number;
  limitKb?: SyncLimit;
  entries: Entry[];
};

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

export function transcriptSnapshot(
  owner: string,
  local = localTranscripts(),
  limitKb = transcriptSync.limitKb
) {
  const snapshot: Snapshot = { owner, v: 1, clearedAt: local.clearedAt, entries: [] };
  // Keep the original format for accounts using the default.
  if (limitKb !== DEFAULT_SYNC_LIMIT) snapshot.limitKb = limitKb;
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(snapshot)).length;
  let limited = false;
  const rows = local.entries
    .filter(shareable)
    .sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : a > b ? 1 : 0));
  for (const [id, { text, language, engine, at, cues }] of rows) {
    if (at <= local.clearedAt) continue;
    const entry: Entry = [id, { text, language: language ?? null, engine, at }];
    if (cues) entry[1].cues = cues;
    let size = encoder.encode(JSON.stringify(entry)).length + 1;
    // Keep an otherwise fitting transcript available to older devices too.
    if (cues && bytes + size > limitKb * 1000) {
      delete entry[1].cues;
      size = encoder.encode(JSON.stringify(entry)).length + 1;
      limited = true;
    }
    if (bytes + size > limitKb * 1000) {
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
    (content.limitKb !== undefined && !isSyncLimit(content.limitKb)) ||
    typeof content.clearedAt !== 'number' ||
    !Number.isSafeInteger(content.clearedAt) ||
    content.clearedAt < 0 ||
    !Array.isArray(content.entries)
  )
    throw new Error('Invalid transcript data');
  const entries = parseTranscripts(JSON.stringify(content.entries)).filter(shareable);
  if (entries.length !== content.entries.length) throw new Error('Invalid transcript entries');
  return { owner, v: 1, clearedAt: content.clearedAt, entries, limitKb: content.limitKb };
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
    let uploading = false;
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
      const remoteLimit = remote.limitKb ?? DEFAULT_SYNC_LIMIT;
      adoptTranscriptSyncLimit(remoteLimit);
      const limit = transcriptSync.limitKb;
      mergeTranscripts(remote.entries, remote.clearedAt);
      const { snapshot, limited } = transcriptSnapshot(owner);
      if (
        JSON.stringify(snapshot) !==
        JSON.stringify(transcriptSnapshot(owner, remote, remoteLimit).snapshot)
      ) {
        uploading = true;
        await core.rpc.account.setSealedData({ event_type: TRANSCRIPT_EVENT, content: snapshot });
      }
      if (active()) {
        confirmTranscriptSyncLimit(limit);
        transcriptSync.status = limited ? 'limited' : 'idle';
      }
    } catch {
      if (active()) {
        transcriptSync.status =
          uploading && transcriptSync.limitKb > DEFAULT_SYNC_LIMIT ? 'uploadError' : 'error';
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
  const unwatch = watchTranscripts(schedule);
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
