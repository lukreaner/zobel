import type { CoreClient } from '#lib/core/client.svelte.js';
import { isRecord } from '#lib/guards.js';
import type { RoomListItemView } from '#src/generated/protocol';
import { aiSettings } from '../settings.svelte.js';
import { visibleRoom } from '../vision/catalogue';
import { source, type Source } from './catalogue';
import { claimAutomatic } from './claims';
import { BYTE_LIMIT } from './documents';
import { LOCAL_LIMIT, type Records } from './index';
import { MistralOcrError, mistralOcr } from './mistral';

// Each non-zero timestamp is a separate, device-local grant. Changing one type
// never backdates the other type. No credentials or media URLs go into these rules.
export type Grant = { room: string; images: number; pdfs: number };
export type AutoStatus =
  | 'idle'
  | 'scanning'
  | 'running'
  | 'paused'
  | 'storage'
  | 'error'
  | Exclude<MistralOcrError['code'], 'invalid'>;

function stamp(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

export function grants(value: unknown): Grant[] {
  if (!Array.isArray(value)) return [];
  const result = new Map<string, Grant>();
  for (const row of value) {
    if (
      !isRecord(row) ||
      typeof row.room !== 'string' ||
      !row.room.startsWith('!') ||
      !stamp(row.images) ||
      !stamp(row.pdfs) ||
      (!row.images && !row.pdfs)
    )
      continue;
    result.set(row.room, { room: row.room, images: row.images, pdfs: row.pdfs });
  }
  return [...result.values()];
}

export function roomChoices(rooms: readonly RoomListItemView[], rules: Grant[]) {
  const available = new Map(
    rooms.filter(visibleRoom).map((room) => [room.room_id, room.display_name])
  );
  const enabled = new Map(rules.map((rule) => [rule.room, rule]));
  return [...new Set([...enabled.keys(), ...available.keys()])].map((id) => ({
    id,
    name: available.get(id) || id,
    available: available.has(id),
    images: !!enabled.get(id)?.images,
    pdfs: !!enabled.get(id)?.pdfs,
  }));
}

export function changeGrant(
  rules: Grant[],
  room: string,
  images: boolean,
  pdfs: boolean,
  available: boolean,
  now: number
) {
  const old = rules.find((rule) => rule.room === room);
  if (((!old?.images && images) || (!old?.pdfs && pdfs)) && !available) return null;
  const next = rules.filter((rule) => rule.room !== room);
  if (images || pdfs)
    next.push({
      room,
      images: images ? old?.images || now : 0,
      pdfs: pdfs ? old?.pdfs || now : 0,
    });
  return next;
}

type State = { automatic: Grant[]; autoStatus: AutoStatus };
type Context = {
  core: CoreClient;
  owner: string;
  state: State;
  records: Records;
  rooms: () => readonly RoomListItemView[];
  active: () => boolean;
  persisted: () => Grant[];
  busy: () => boolean;
  syncing: () => Promise<void> | undefined;
  save: (row: Source, text: string) => void;
};

// Account-bound, sequential worker. Room events are wakeups, not proof of an
// attachment. Read only the opted-in kinds from the local, newest-first index.
export class AutomaticOcr {
  private timer?: ReturnType<typeof setTimeout>;
  private fallback?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private controller?: AbortController;
  private pending = false;
  private sending?: { room: string; type: 'images' | 'pdfs'; since: number };
  private readonly recent = new Map<string, number>();
  private readonly claimed = new Set<string>();

  constructor(private readonly ctx: Context) {}

  stop() {
    clearTimeout(this.timer);
    clearInterval(this.fallback);
    this.timer = undefined;
    this.fallback = undefined;
    this.controller?.abort();
    this.controller = undefined;
    this.sending = undefined;
    this.pending = false;
    this.recent.clear();
    this.ctx.state.autoStatus = 'idle';
  }

  // Unrelated changes must not cancel an already billable request for a different chat.
  configure() {
    const current = this.sending;
    if (
      current &&
      this.ctx.state.automatic.some(
        (rule) => rule.room === current.room && rule[current.type] === current.since
      )
    ) {
      this.pending = true;
      return;
    }
    this.restart();
  }

  // Submitting a file manually also consumes its automatic attempt. A later
  // explicit manual retry remains possible, including after a timeout.
  async manual(row: Source) {
    const rule = this.ctx.state.automatic.find((grant) => grant.room === row.room);
    if (!rule) return;
    const since = row.format === 'pdf' ? rule.pdfs : rule.images;
    if (!since || row.time <= since) return;
    try {
      await claimAutomatic(this.ctx.owner, row.key);
      this.claimed.add(row.key);
    } catch {
      this.ctx.state.autoStatus = 'storage';
    }
  }

  restart() {
    this.stop();
    if (!this.ctx.state.automatic.length) return;
    this.wake();
    // Includes delayed decryptions and chats without open timelines.
    let ticks = 0;
    this.fallback = setInterval(() => {
      // A less frequent deeper pass catches delayed decryption without
      // walking months of attachment history on every sync cycle.
      if (++ticks % 15 === 0) this.recent.clear();
      this.wake();
    }, 120000);
  }

  wake() {
    if (!this.ctx.active() || !this.ctx.state.automatic.length || this.timer) return;
    if (this.running) {
      this.pending = true;
      return;
    }
    if (this.ctx.state.autoStatus !== 'idle') return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (!this.ctx.active() || this.ctx.busy() || !navigator.onLine) return;
      const controller = new AbortController();
      this.controller = controller;
      this.running = this.process(controller.signal)
        .catch(() => {
          if (!controller.signal.aborted && this.ctx.active()) this.ctx.state.autoStatus = 'error';
        })
        .finally(() => {
          this.running = undefined;
          if (this.controller === controller) {
            this.controller = undefined;
            const state = this.ctx.state;
            if (state.autoStatus === 'scanning' || state.autoStatus === 'running')
              state.autoStatus = 'idle';
          }
          if (this.pending) {
            this.pending = false;
            this.wake();
          }
        });
    }, 1200);
  }

  // Manual work waits for a billable request already in flight, then takes priority.
  drain() {
    return this.running;
  }

  private async process(signal: AbortSignal) {
    const { state, core, records, owner } = this.ctx;
    state.autoStatus = 'scanning';
    const current = () => !signal.aborted && this.ctx.active();
    const available = () => current() && !this.ctx.busy();
    const visible = (id: string) =>
      visibleRoom(this.ctx.rooms().find((room) => room.room_id === id));
    await this.ctx.syncing();
    if (!available()) return;
    const key = aiSettings.keys.mistral?.trim();
    if (!key) {
      state.autoStatus = 'auth';
      return;
    }
    const now = Date.now();
    for (const grant of state.automatic) {
      if (!available()) return;
      if (!visible(grant.room)) continue;
      for (const type of ['images', 'pdfs'] as const) {
        const since = grant[type];
        if (!since) continue;
        const scope = type + grant.room;
        const floor = Math.max(since, records.clearedAt, this.recent.get(scope) ?? 0);
        const remainsGranted = () =>
          this.ctx.persisted().some((rule) => rule.room === grant.room && rule[type] === since);
        let from: string | null = null;
        let scanned = 0;
        do {
          if (!available() || !visible(grant.room) || !remainsGranted()) return;
          const page = await core.rpc.rooms.attachments({
            room_id: grant.room,
            kind: type === 'images' ? 'media' : 'file',
            from,
            limit: 50,
          });
          if (!available()) return;
          for (const item of page.items) {
            if (!available()) return;
            if (!stamp(item.timestamp) || item.timestamp <= floor || item.timestamp > now) continue;
            const row = await source(grant.room, item);
            if (!row || (type === 'images' ? row.content.kind !== 'image' : row.format !== 'pdf'))
              continue;
            const allowed = () =>
              current() &&
              visible(row.room) &&
              remainsGranted() &&
              key === aiSettings.keys.mistral?.trim() &&
              row.time > records.clearedAt &&
              records.index.get(row.key)?.model !== 'mistral';
            if (!available()) return;
            if (
              this.claimed.has(row.key) ||
              records.index.get(row.key)?.model === 'mistral' ||
              !allowed()
            )
              continue;
            state.autoStatus = 'running';
            let bytes;
            try {
              bytes = await core.media.fetchMedia(row.content.source, 0, 0, true);
            } catch {
              if (current()) state.autoStatus = 'error';
              return;
            }
            if (!available()) return;
            if (!allowed()) continue;
            if (!bytes.length || bytes.length > BYTE_LIMIT) {
              this.claimed.add(row.key);
              continue;
            }
            // Commit the attempt before exposing bytes to a billable API, even if
            // this tab crashes, the response is lost, or the index is cleared.
            let fresh: boolean;
            try {
              fresh = await claimAutomatic(owner, row.key);
            } catch {
              if (current()) state.autoStatus = 'storage';
              return;
            }
            this.claimed.add(row.key);
            if (!fresh || !allowed()) continue;
            this.sending = { room: row.room, type, since };
            try {
              const text = await mistralOcr(
                bytes,
                type === 'images' ? 'image' : 'pdf',
                key,
                signal,
                allowed
              );
              if (allowed()) this.ctx.save(row, text);
            } catch (error) {
              if (!current()) return;
              if (error instanceof MistralOcrError && error.code === 'invalid') continue;
              state.autoStatus =
                error instanceof MistralOcrError && error.code !== 'invalid' ? error.code : 'error';
              return;
            } finally {
              this.sending = undefined;
            }
          }
          scanned += page.items.length;
          if (
            !page.items.length ||
            page.items.some((item) => item.timestamp <= floor) ||
            from === page.next_batch
          )
            break;
          from = page.next_batch;
        } while (from !== null && scanned < LOCAL_LIMIT);
        this.recent.set(scope, now - 120000);
      }
    }
  }
}
