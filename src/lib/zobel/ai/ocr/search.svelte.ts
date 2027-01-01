import type { CoreClient } from '#lib/core/client.svelte.js';
import { isRecord } from '#lib/guards.js';
import { readJson, removeLocalValue, scopedKey, tryWriteJson } from '#lib/platform/local-json.js';
import type { RoomListItemView } from '#src/generated/protocol';
import { isCoreError } from '#src/transport';
import { aiSettings } from '../settings.svelte.js';
import { visibleRoom } from '../vision/catalogue';
import { openEncryptedSnapshot } from '../vision/storage';
import type { SyncStatus } from '../vision/sync';
import {
  AutomaticOcr,
  changeGrant,
  grants,
  roomChoices,
  type AutoStatus,
  type Grant,
} from './automatic';
import { catalogue, type Source } from './catalogue';
import { BYTE_LIMIT, readDocument, TEXT_LIMIT } from './documents';
import { exchange, OCR_EVENT, snapshot, SYNC_LIMITS, trim, unpack, type Records } from './index';
import {
  install,
  installedModels,
  models,
  removeModels,
  type LocalModel,
  type Model,
} from './models';
import { mistralOcr, MistralOcrError } from './mistral';
import { ModelError, recognizer, type OcrProgress } from './recognize';

type Options = { enabled: boolean; model: Model; sync: boolean; automatic: Grant[] };
type Status =
  | 'idle'
  | 'starting'
  | 'scanning'
  | 'indexing'
  | 'paused'
  | 'complete'
  | 'partial'
  | 'storage'
  | 'error'
  | 'downloadError'
  | 'offline'
  | 'rateLimited'
  | 'modelError'
  | 'mistralPaused'
  | 'mistralPartial'
  | 'mistralAuth'
  | 'mistralNetwork'
  | 'mistralService'
  | 'mistralRateLimited';

export interface MistralFile {
  key: string;
  filename: string;
  room: string;
  time: number;
  pdf: boolean;
}

export interface MistralReview {
  files: MistralFile[];
  current: () => boolean;
  submit: (selection: readonly string[]) => Promise<void>;
}

function cloudCandidate(row: Source, records: Records) {
  return (
    (row.content.kind === 'image' || row.format === 'pdf') &&
    records.index.get(row.key)?.model !== 'mistral'
  );
}

function options(value: unknown): Options {
  const saved = isRecord(value) ? value : {};
  return {
    enabled: saved.enabled === true,
    model: models.find((key) => key === saved.model) ?? 'fast',
    sync: saved.sync === true,
    automatic: saved.enabled === true && saved.model === 'mistral' ? grants(saved.automatic) : [],
  };
}

function fresh() {
  return {
    ...options(null),
    ready: false,
    installed: [] as LocalModel[],
    downloading: false,
    progress: 0,
    count: 0,
    processed: 0,
    total: 0,
    done: 0,
    skipped: 0,
    limit: SYNC_LIMITS[0],
    revision: 0,
    syncStatus: 'idle' as SyncStatus,
    autoStatus: 'idle' as AutoStatus,
    status: 'idle' as Status,
  };
}

export const ocr = $state(fresh());
let current: OcrSearch | undefined;

// Account-scoped like image search. Downloads, model choice and scans are device-local.
class OcrSearch {
  private db?: Awaited<ReturnType<typeof openEncryptedSnapshot>>;
  private records?: Records;
  private generation = 0;
  private download?: AbortController;
  private scan?: AbortController;
  private auto?: AutomaticOcr;
  private reviewId = $state(0);
  private sending = false;
  private timer?: ReturnType<typeof setTimeout>;
  private unsubscribe?: () => void;
  private syncing?: Promise<void>;
  private again = false;
  private cached?: { at: number; rows: Source[] };
  private loading?: Promise<Source[]>;
  private drafts = new AbortController();
  private get key() {
    return 'zobel.ocr:' + this.owner;
  }
  private active = () =>
    current === this && this.core.session?.user_id === this.owner && ocr.enabled;

  constructor(
    private readonly core: CoreClient,
    private readonly owner: string,
    private readonly rooms: () => readonly RoomListItemView[]
  ) {}

  start() {
    Object.assign(ocr, fresh(), this.savedOptions());
    if (ocr.enabled) void this.open();
  }

  automaticRooms() {
    return roomChoices(this.rooms(), ocr.automatic);
  }

  private savedOptions() {
    return readJson(this.key, options, options(null));
  }

  private onStorage = (event: StorageEvent) => {
    if (!this.active() || (event.key !== null && event.key !== scopedKey(this.key))) return;
    const saved = this.savedOptions();
    if (ocr.model !== 'mistral') return;
    ocr.automatic = saved.automatic;
    this.auto?.configure();
  };

  setAutomatic(room: string, images: boolean, pdfs: boolean) {
    if (!this.active() || !this.auto || ocr.model !== 'mistral' || !ocr.ready) return false;
    const item = this.rooms().find((candidate) => candidate.room_id === room);
    const available = !!aiSettings.keys.mistral?.trim() && visibleRoom(item);
    const now = Math.max(Date.now(), item?.latest_event?.timestamp ?? 0);
    const next = changeGrant(ocr.automatic, room, images, pdfs, available, now);
    if (!next) return false;
    if (!tryWriteJson(this.key, options({ ...ocr, automatic: next }))) {
      // A failed revocation must still stop this device from sending.
      this.auto.stop();
      removeLocalValue(this.key);
      ocr.automatic = [];
      ocr.autoStatus = 'storage';
      return false;
    }
    ocr.automatic = next;
    this.auto.configure();
    return true;
  }

  resumeAutomatic() {
    if (this.active()) this.auto?.restart();
  }

  update(change: Partial<Omit<Options, 'automatic'>>) {
    const next = options({ ...ocr, ...change });
    if (!tryWriteJson(this.key, next)) {
      removeLocalValue(this.key);
      next.automatic = [];
      this.auto?.stop();
      ocr.autoStatus = 'storage';
    }
    if (!next.enabled) {
      this.stop();
      Object.assign(ocr, fresh(), next);
      return;
    }
    if (next.model !== ocr.model) {
      this.auto?.stop();
      this.pause();
      this.cancelDownload();
      if (ocr.ready) ocr.status = 'idle';
    }
    const starting = !ocr.enabled;
    Object.assign(ocr, next);
    if (starting) void this.open();
    else if (change.sync !== undefined) {
      clearTimeout(this.timer);
      ocr.syncStatus = 'idle';
      this.schedule();
    }
  }

  private async open() {
    const generation = ++this.generation;
    this.drafts = new AbortController();
    const valid = () => this.active() && this.generation === generation;
    ocr.status = 'starting';
    try {
      const installed = await installedModels();
      const db = await openEncryptedSnapshot('zobel-ocr-v1', this.owner);
      if (!valid()) {
        db.close();
        return;
      }
      this.db = db;
      this.records = unpack(this.owner, db.snapshot);
      Object.assign(ocr, { ready: true, installed, status: 'idle', limit: this.records.limit });
      this.refresh();
      this.auto = new AutomaticOcr({
        core: this.core,
        owner: this.owner,
        state: ocr,
        records: this.records,
        rooms: this.rooms,
        active: () => valid() && ocr.model === 'mistral' && !this.core.accountLocked,
        persisted: () => this.savedOptions().automatic,
        busy: () => !!this.scan,
        syncing: () => (ocr.sync ? this.syncing : undefined),
        save: (row, text) => {
          if (!valid() || !this.records) return;
          this.record(this.records, row, text, 'mistral');
          this.cached = undefined;
          this.save();
          this.schedule(300);
        },
      });
      window.addEventListener('storage', this.onStorage);
      this.unsubscribe = this.core.subscribeEvents((event) => {
        if (event.type === 'search_coverage') this.cached = undefined;
        if (
          event.type === 'search_coverage' ||
          event.type === 'room_list_diff' ||
          event.type === 'timeline_diff' ||
          event.type === 'sync_status' ||
          event.type === 'account_lock_changed'
        )
          this.auto?.wake();
        if (
          event.type === 'encryption_status' ||
          (event.type === 'account_data_changed' && event.event_type === OCR_EVENT)
        )
          this.schedule(300);
      });
      if (ocr.sync) await this.sync();
      if (valid()) this.auto.restart();
    } catch {
      if (valid()) ocr.status = 'storage';
    }
  }

  private record(records: Records, row: Source, text: string, model: Model | 'text') {
    records.index.set(row.key, {
      model,
      text: text.slice(0, TEXT_LIMIT).replace(/\s+/gu, ' ').trim(),
      time: row.time,
      at: Math.max(Date.now(), records.clearedAt + 1),
    });
  }

  private refresh() {
    if (!this.records) return;
    trim(this.records);
    ocr.processed = this.records.index.size;
    ocr.count = Array.from(this.records.index.values()).filter((row) => row.text).length;
    ocr.limit = this.records.limit;
    ocr.revision++;
  }

  private save() {
    if (!this.records || !this.db) return;
    this.refresh();
    const db = this.db;
    void db.save(snapshot(this.owner, this.records, true).content).catch(() => {
      if (this.active() && this.db === db) ocr.status = 'storage';
    });
  }

  setLimit(limit: number) {
    if (!this.records || !SYNC_LIMITS.includes(limit)) return;
    this.records.updated = Math.max(Date.now(), this.records.updated + 1);
    this.records.limit = limit;
    this.save();
    this.schedule();
  }

  private schedule(delay = 0) {
    if (!this.active() || !ocr.sync) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), delay);
  }

  private async sync() {
    const records = this.records;
    const valid = () => this.active() && ocr.sync && this.records === records;
    if (!records || !valid()) return;
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    ocr.syncStatus = 'busy';
    const clearedAt = records.clearedAt;
    const task = exchange(this.core, this.owner, records, valid, () => {
      // A clear on another device must stop this scan from re-adding the same files.
      if (records.clearedAt > clearedAt) {
        this.auto?.restart();
        if (this.scan) {
          this.pause();
          return;
        }
        this.reviewId++;
      }
      this.save();
    })
      .then((status) => {
        if (valid()) ocr.syncStatus = status;
      })
      .catch(() => {
        if (valid()) {
          ocr.syncStatus = 'error';
          this.schedule(60000);
        }
      });
    this.syncing = task;
    await task;
    if (this.syncing !== task) return;
    this.syncing = undefined;
    if (this.again) {
      this.again = false;
      this.schedule(300);
    }
  }

  async install() {
    const model = ocr.model;
    if (model === 'mistral' || !this.active() || this.download || this.scan) return;
    const controller = new AbortController();
    this.download = controller;
    Object.assign(ocr, { downloading: true, progress: 0, status: 'idle' });
    try {
      await install(model, controller.signal, (progress) => {
        if (this.download === controller) ocr.progress = progress;
      });
      const installed = await installedModels();
      if (this.active() && this.download === controller) ocr.installed = installed;
    } catch {
      if (this.active() && this.download === controller && !controller.signal.aborted)
        ocr.status = 'downloadError';
    } finally {
      if (this.download === controller) {
        this.download = undefined;
        ocr.downloading = false;
      }
    }
  }

  cancelDownload() {
    this.download?.abort();
  }

  async remove() {
    if (!this.active() || this.scan || this.download) return;
    const generation = this.generation;
    try {
      await removeModels();
      if (this.active() && generation === this.generation) ocr.installed = [];
    } catch {
      if (this.active() && generation === this.generation) ocr.status = 'storage';
    }
  }

  private async sources(force = false) {
    if (!force && this.cached && Date.now() - this.cached.at < 30000) return this.cached.rows;
    if (this.loading) return this.loading;
    const generation = this.generation;
    const valid = () => this.active() && generation === this.generation;
    const task = catalogue(this.core, this.rooms(), valid);
    this.loading = task;
    try {
      const rows = await task;
      if (valid()) this.cached = { rows, at: Date.now() };
      return rows;
    } finally {
      if (this.loading === task) this.loading = undefined;
    }
  }

  // Read only catalogue metadata before consent. The review is single use and bound
  // to this account. Never grant permission to upload files discovered later.
  async reviewMistral(): Promise<MistralReview | null> {
    const records = this.records;
    if (!this.active() || !records || this.scan || ocr.model !== 'mistral') return null;
    const controller = new AbortController();
    const id = ++this.reviewId;
    this.scan = controller;
    const valid = () =>
      this.active() && this.records === records && id === this.reviewId && ocr.model === 'mistral';
    ocr.status = 'scanning';
    try {
      if (this.auto) await this.auto.drain();
      if (ocr.sync && this.syncing) await this.syncing;
      if (!valid()) return null;
      const rows = await this.sources(true);
      if (!valid()) return null;
      /* eslint-disable svelte/prefer-svelte-reactivity -- temporary lookup tables for a single review */
      const names = new Map(this.rooms().map((room) => [room.room_id, room.display_name]));
      const seen = new Set<string>();
      const files: MistralFile[] = [];
      for (const row of rows) {
        if (!cloudCandidate(row, records) || seen.has(row.key)) continue;
        seen.add(row.key);
        files.push({
          key: row.key,
          filename: row.content.filename,
          room: names.get(row.room) || row.room,
          time: row.time,
          pdf: row.format === 'pdf',
        });
      }
      ocr.status = 'idle';
      return {
        files,
        current: valid,
        submit: async (selection) => {
          if (!valid() || this.scan) return;
          const approved = new Set(selection.filter((key) => seen.has(key)));
          if (!approved.size) return;
          await this.index(approved);
        },
      };
      /* eslint-enable svelte/prefer-svelte-reactivity */
    } catch {
      if (valid()) ocr.status = 'error';
      return null;
    } finally {
      if (this.scan === controller) {
        this.scan = undefined;
        this.auto?.wake();
      }
    }
  }

  // This entry point stays local even if a cloud model was selected previously.
  run() {
    return this.index();
  }

  private async index(approved?: Set<string>) {
    const records = this.records;
    if (!this.active() || !records || this.download || this.scan) return;
    this.reviewId++;
    const model = ocr.model;
    const key = approved ? aiSettings.keys.mistral?.trim() : undefined;
    if (approved && (!key || model !== 'mistral')) {
      ocr.status = 'mistralAuth';
      return;
    }
    const controller = new AbortController();
    this.scan = controller;
    this.sending = !!approved;
    const valid = () => this.active() && this.scan === controller;
    const engine =
      model !== 'mistral' && ocr.installed.includes(model)
        ? recognizer(model, controller.signal)
        : null;
    Object.assign(ocr, { status: 'scanning', done: 0, skipped: 0, total: 0 });
    try {
      if (this.auto) await this.auto.drain();
      if (ocr.sync && this.syncing) await this.syncing;
      if (!valid()) return;
      const rows = await this.sources(true);
      if (!valid()) return;
      const pending = rows.filter((row) => {
        if (approved) return approved.delete(row.key) && cloudCandidate(row, records);
        if (row.content.kind === 'image' && !engine) return false;
        const previous = records.index.get(row.key);
        if (!previous) return true;
        return !!engine && (!row.format || row.format === 'pdf') && previous.model !== model;
      });
      ocr.total = pending.length;
      ocr.status = 'indexing';
      for (const row of pending) {
        if (!valid()) return;
        const visible = () => visibleRoom(this.rooms().find((room) => room.room_id === row.room));
        if (!visible()) continue;
        try {
          const bytes = await this.core.media.fetchMedia(row.content.source, 0, 0, true);
          if (!valid()) return;
          if (!visible()) continue;
          if (!bytes.length || bytes.length > BYTE_LIMIT) throw new Error('Invalid size');
          let text: string;
          if (approved && key) {
            if (key !== aiSettings.keys.mistral?.trim()) {
              ocr.status = 'mistralAuth';
              return;
            }
            if (!cloudCandidate(row, records)) continue;
            await this.auto?.manual(row);
            if (!valid()) return;
            text = await mistralOcr(
              bytes,
              row.format === 'pdf' ? 'pdf' : 'image',
              key,
              controller.signal,
              () =>
                valid() &&
                visible() &&
                cloudCandidate(row, records) &&
                key === aiSettings.keys.mistral?.trim()
            );
          } else if (row.format)
            text = await readDocument(row.format, bytes, controller.signal, engine?.read);
          else if (engine) text = await engine.read(new Blob([bytes]));
          else continue;
          if (!valid()) return;
          if (!visible()) continue;
          this.record(
            records,
            row,
            text,
            approved || (engine && (!row.format || row.format === 'pdf')) ? model : 'text'
          );
        } catch (error) {
          if (!valid()) return;
          if (approved && key !== aiSettings.keys.mistral?.trim()) {
            ocr.status = 'mistralAuth';
            return;
          }
          if (error instanceof MistralOcrError && error.code !== 'invalid') {
            ocr.status = (
              {
                auth: 'mistralAuth',
                rateLimited: 'mistralRateLimited',
                network: 'mistralNetwork',
                service: 'mistralService',
              } as const
            )[error.code];
            return;
          }
          if (error instanceof ModelError) {
            ocr.status = 'modelError';
            return;
          }
          if (isCoreError(error, 'rate_limited') || !navigator.onLine) {
            ocr.status = !navigator.onLine ? 'offline' : 'rateLimited';
            return;
          }
          ocr.skipped++;
        }
        ocr.done++;
        if (ocr.done % 25 === 0) this.save();
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      ocr.status = ocr.skipped ? (approved ? 'mistralPartial' : 'partial') : 'complete';
    } catch {
      if (valid()) ocr.status = 'error';
    } finally {
      engine?.stop();
      if (valid()) {
        this.scan = undefined;
        this.sending = false;
        this.auto?.wake();
        this.save();
        this.schedule();
      }
    }
  }

  pause() {
    this.reviewId++;
    if (!this.scan) return;
    this.scan.abort();
    this.scan = undefined;
    this.save();
    this.schedule();
    ocr.status = this.sending ? 'mistralPaused' : 'paused';
    this.sending = false;
  }

  clear() {
    if (!this.records) return;
    this.pause();
    this.records.index.clear();
    if (ocr.automatic.length) {
      // Even if only the local copy was cleared, don't re-upload older attachments.
      const now = Date.now();
      ocr.automatic = ocr.automatic.map(({ room, images, pdfs }) => ({
        room,
        images: images && Math.max(images, now),
        pdfs: pdfs && Math.max(pdfs, now),
      }));
      if (!tryWriteJson(this.key, options(ocr))) {
        removeLocalValue(this.key);
        ocr.automatic = [];
      }
      this.auto?.restart();
    }
    if (ocr.sync) this.records.clearedAt = Math.max(Date.now(), this.records.clearedAt + 1);
    this.save();
    this.schedule();
    ocr.status = 'idle';
  }

  async search<T>(match: (rows: Source[], records: Records) => T[], signal: AbortSignal) {
    const records = this.records;
    if (!this.active() || !records) return [];
    const rows = await this.sources();
    if (signal.aborted || this.records !== records || !this.active()) return [];
    return match(rows, records);
  }

  // Never write a draft to the index or upload it with synced OCR data.
  async checkDraft(
    images: readonly Blob[],
    cancel: AbortSignal,
    matches: (text: string) => boolean,
    progress: (current: number, step: OcrProgress) => void
  ) {
    const local = ocr.model === 'mistral' ? ocr.installed.at(0) : ocr.model;
    if (!local || !ocr.installed.includes(local)) return false;
    const signal = AbortSignal.any([this.drafts.signal, cancel]);
    const engine = recognizer(local, signal);
    try {
      for (const [index, file] of images.entries()) {
        if (!this.active() || signal.aborted) return false;
        if (file.size > BYTE_LIMIT) continue;
        const text = await engine.read(file, (step) => progress(index + 1, step)).catch(() => null);
        if (text && this.active() && !signal.aborted && matches(text)) return true;
      }
      return false;
    } finally {
      engine.stop();
    }
  }

  stop() {
    this.generation++;
    window.removeEventListener('storage', this.onStorage);
    this.auto?.stop();
    this.auto = undefined;
    this.drafts.abort();
    this.cancelDownload();
    this.download = undefined;
    this.pause();
    clearTimeout(this.timer);
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.syncing = undefined;
    this.again = false;
    this.db?.close();
    this.db = undefined;
    this.records = undefined;
    this.cached = undefined;
    this.loading = undefined;
  }
}

export function startOcrSearch(
  core: CoreClient,
  owner: string,
  rooms: () => readonly RoomListItemView[]
) {
  const service = new OcrSearch(core, owner, rooms);
  current = service;
  service.start();
  return () => {
    service.stop();
    if (current === service) {
      current = undefined;
      Object.assign(ocr, fresh());
    }
  };
}

export function ocrSearch() {
  return current;
}
