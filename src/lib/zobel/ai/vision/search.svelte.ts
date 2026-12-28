import type { RoomListItemView, SearchFilter } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { isCoreError } from '#src/transport';
import { startOcrSearch } from '../ocr/search.svelte.js';
import { catalogue, rank, type Picture, visibleRoom } from './catalogue';
import { downloadModel, installedModels, removeModels, type Encoder } from './models';
import { options, restriction, sensitivities, type Options } from './settings';
import { embed, stopEncoder } from './encoder';
import { openIndex } from './storage';
import { exchange, type SyncStatus } from './sync';
import { IMAGE_EVENT, MAX_LOCAL, SHARE_COUNTS, DEFAULT_SHARE, compress, newest } from './vectors';

type Status =
  | 'idle'
  | 'starting'
  | 'scanning'
  | 'indexing'
  | 'complete'
  | 'partial'
  | 'paused'
  | 'wifi'
  | 'charging'
  | 'error'
  | 'offline'
  | 'modelError'
  | 'rateLimited'
  | 'storage'
  | 'downloadError';
type Platform = Navigator & {
  connection?: { type?: string };
  getBattery?: () => Promise<{ charging: boolean }>;
};
const fresh = () => ({
  ...options(null),
  text: false,
  image: false,
  ready: false,
  download: null as Encoder | null,
  progress: 0,
  total: 0,
  count: 0,
  shareCount: DEFAULT_SHARE.count,
  skipped: 0,
  revision: 0,
  status: 'idle' as Status,
  syncStatus: 'idle' as SyncStatus,
});
export const vision = $state(fresh());
let current: ImageSearch | undefined;

// One session per signed-in account. Keep media keys in memory only.
class ImageSearch {
  private records?: Awaited<ReturnType<typeof openIndex>>;
  private timer?: ReturnType<typeof setTimeout>;
  private syncTimer?: ReturnType<typeof setTimeout>;
  private unsubscribe?: () => void;
  private download?: AbortController;
  private syncing?: Promise<void>;
  private syncAgain = false;
  private scan?: Promise<Picture[]>;
  private cached?: { at: number; rows: Picture[] };
  private running = false;
  private paused = false;
  // Keep failed keys local and temporary. Automatic scans should not repeatedly
  // download broken media, and a manual retry should reach unseen pictures first.
  private retryAfter = new Map<string, number>();
  private scanGeneration = 0;
  private lastQuery = 0;
  private enabledGeneration = 0;
  private get settingsKey() {
    return 'zobel.vision:' + this.owner;
  }
  constructor(
    readonly core: CoreClient,
    readonly owner: string,
    readonly rooms: () => readonly RoomListItemView[]
  ) {}
  private active = () =>
    current === this && this.core.session?.user_id === this.owner && vision.enabled;
  start() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(this.settingsKey);
    } catch {
      /* Session only. */
    }
    Object.assign(vision, fresh(), options(saved));
    if (vision.enabled) void this.load();
  }
  update(change: Partial<Options>) {
    const wasEnabled = vision.enabled;
    const wasSync = vision.sync;
    Object.assign(vision, change);
    const { enabled, automatic, sync, wifi, charging, sensitivity } = vision;
    try {
      localStorage.setItem(
        this.settingsKey,
        JSON.stringify({ enabled, automatic, sync, wifi, charging, sensitivity })
      );
    } catch {
      /* Session only. */
    }
    if (!enabled) {
      this.stop();
      Object.assign(vision, fresh(), { automatic, sync, wifi, charging, sensitivity });
      return;
    }
    if (!wasEnabled) {
      void this.load();
      return;
    }
    if (wasSync !== sync) {
      clearTimeout(this.syncTimer);
      vision.syncStatus = 'idle';
      if (sync) this.scheduleSync(0);
    }
    if (
      change.automatic !== undefined ||
      change.wifi !== undefined ||
      change.charging !== undefined
    ) {
      if (this.running) this.pause();
      this.paused = false;
      this.automatic();
    }
  }
  private async load() {
    const generation = ++this.enabledGeneration;
    vision.status = 'starting';
    try {
      const installed = await installedModels();
      const records = await openIndex(this.owner);
      if (!this.active() || generation !== this.enabledGeneration) {
        records.close();
        return;
      }
      this.records = records;
      Object.assign(vision, installed, {
        ready: true,
        status: 'idle',
        count: records.index.size,
        shareCount: records.share.count,
      });
      this.unsubscribe = this.core.subscribeEvents((event) => {
        if (event.type === 'account_data_changed' && event.event_type === IMAGE_EVENT)
          this.scheduleSync(300);
      });
      if (vision.sync) await this.sync();
      if (this.active() && generation === this.enabledGeneration) this.automatic();
    } catch {
      if (this.active() && generation === this.enabledGeneration) vision.status = 'storage';
    }
  }
  private save() {
    const records = this.records;
    if (!records) return;
    vision.count = records.index.size;
    vision.shareCount = records.share.count;
    vision.revision++;
    void records.save(records.index, records.clearedAt, records.share).catch(() => {
      if (this.active() && this.records === records) vision.status = 'storage';
    });
  }
  setShareCount(count: number) {
    const records = this.records;
    if (!records || !SHARE_COUNTS.includes(count) || count === records.share.count) return;
    records.share = { count, updated: Math.max(Date.now(), records.share.updated + 1) };
    this.save();
    this.scheduleSync(0);
  }
  scheduleSync(delay = 2000) {
    if (!this.active() || !vision.sync) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.sync(), delay);
  }
  private async sync() {
    const records = this.records;
    const active = () => this.active() && vision.sync && this.records === records;
    if (!records || !active()) return;
    if (this.syncing) {
      this.syncAgain = true;
      return this.syncing;
    }
    vision.syncStatus = 'busy';
    const task = exchange(this.core, this.owner, records, active, () => {
      this.save();
    })
      .then((status) => {
        if (active()) vision.syncStatus = status;
      })
      .catch(() => {
        if (active()) {
          vision.syncStatus = 'error';
          this.scheduleSync(60000);
        }
      });
    this.syncing = task;
    await task;
    if (this.syncing !== task) return;
    this.syncing = undefined;
    if (this.syncAgain) {
      this.syncAgain = false;
      this.scheduleSync(300);
    }
  }
  async install(kind: Encoder) {
    if (this.download || this.running || !this.active()) return;
    const controller = new AbortController();
    this.download = controller;
    vision.progress = 0;
    vision.status = 'idle';
    vision.download = kind;
    try {
      await downloadModel(kind, controller.signal, (progress) => {
        if (this.download === controller) vision.progress = progress;
      });
      if (this.active() && this.download === controller) {
        vision[kind] = true;
        this.automatic();
      }
    } catch {
      if (this.active() && this.download === controller && !controller.signal.aborted)
        vision.status = 'downloadError';
    } finally {
      if (this.download === controller) {
        this.download = undefined;
        vision.download = null;
      }
    }
  }
  cancelDownload() {
    this.download?.abort();
  }
  async remove() {
    if (this.download) return;
    this.pause();
    stopEncoder();
    vision.image = false;
    vision.text = false;
    vision.status = 'idle';
    try {
      await removeModels();
    } catch {
      if (this.active()) vision.status = 'storage';
    }
  }
  private automatic() {
    clearTimeout(this.timer);
    if (!this.active() || !vision.image || !vision.automatic || this.paused) return;
    this.timer = setTimeout(() => void this.run(false), 5000);
  }
  private async pictures(refresh = false) {
    if (!refresh && this.cached && Date.now() - this.cached.at < 60000) return this.cached.rows;
    if (this.scan) return this.scan;
    const generation = this.enabledGeneration;
    const active = () => this.active() && generation === this.enabledGeneration;
    const task = catalogue(this.core, this.rooms(), active);
    this.scan = task;
    try {
      const rows = await task;
      if (active()) this.cached = { rows, at: Date.now() };
      return rows;
    } finally {
      if (this.scan === task) this.scan = undefined;
    }
  }
  async run(manual: boolean) {
    if (!this.active() || this.running || !this.records || !vision.image || this.download) return;
    clearTimeout(this.timer);
    if (manual) this.paused = false;
    if (this.paused) return;
    this.running = true;
    const generation = ++this.scanGeneration;
    const alive = () => this.active() && generation === this.scanGeneration;
    const records = this.records;
    const platform = navigator as Platform;
    let dirty = 0;
    vision.status = 'scanning';
    vision.skipped = 0;
    try {
      const battery = vision.charging
        ? await platform.getBattery?.().catch(() => undefined)
        : undefined;
      const blocked = () => restriction(vision, platform.connection?.type, battery?.charging);
      if (!alive()) return;
      const wait = blocked();
      if (wait) {
        vision.status = wait;
        return;
      }
      if (vision.sync && this.syncing) await this.syncing;
      if (!alive()) return;
      const rows = await this.pictures(true);
      if (!alive()) return;
      vision.total = rows.length;
      vision.status = 'indexing';
      const allowed = new Set(
        this.rooms()
          .filter(visibleRoom)
          .map((room) => room.room_id)
      );
      const pending = rows.filter((row) => allowed.has(row.room) && !records.index.has(row.key));
      const retry = this.retryAfter;
      const keys = new Set(pending.map((row) => row.key));
      for (const key of retry.keys()) if (!keys.has(key)) retry.delete(key);
      pending.sort((a, b) => Number(retry.has(a.key)) - Number(retry.has(b.key)));
      for (const row of pending) {
        if (!alive()) return;
        if (records.index.has(row.key)) continue;
        if (!manual && (retry.get(row.key) ?? 0) > Date.now()) {
          vision.skipped++;
          continue;
        }
        if (!visibleRoom(this.rooms().find((room) => room.room_id === row.room))) continue;
        const reason = blocked();
        if (reason) {
          vision.status = reason;
          return;
        }
        if (!manual && Date.now() - this.lastQuery < 10000) {
          vision.status = 'idle';
          return;
        }
        const { content } = row;
        if ((content.width ?? 0) * (content.height ?? 0) > 50000000 && !content.thumbnail) {
          vision.skipped++;
          continue;
        }
        let bytes: Uint8Array<ArrayBuffer> | undefined;
        try {
          bytes = await this.core.media.fetchMedia(
            content.thumbnail ?? content.source,
            320,
            320,
            true
          );
        } catch (error) {
          if (!alive()) return;
          if (isCoreError(error, 'rate_limited')) {
            vision.status = 'rateLimited';
            return;
          }
          if (!navigator.onLine) {
            vision.status = 'offline';
            return;
          }
          // A whole batch of attachments may have expired on one homeserver.
          // Keep going so it cannot block other rooms or older pictures.
        }
        if (!alive()) return;
        let vector: Float32Array | null = null;
        if (bytes?.length && bytes.length <= 20 * 1024 * 1024) {
          try {
            vector = await embed(bytes);
          } catch {
            if (!alive()) return;
            stopEncoder();
            vision.status = 'modelError';
            return;
          }
          if (!alive()) return;
        }
        if (!vector) {
          retry.set(row.key, Date.now() + 60 * 60 * 1000);
          vision.skipped++;
        } else {
          retry.delete(row.key);
          records.index.set(row.key, {
            at: Math.max(Date.now(), records.clearedAt + 1),
            time: row.time,
            data: compress(vector),
          });
          dirty++;
          if (dirty >= 100) {
            this.trim();
            this.save();
            this.scheduleSync(30000);
            dirty = 0;
          }
          vision.count = records.index.size;
        }
        await new Promise((resolve) => setTimeout(resolve, manual ? 30 : 300));
      }
      vision.status = vision.skipped ? 'partial' : 'complete';
    } catch {
      if (alive()) vision.status = 'error';
    } finally {
      if (alive()) {
        this.running = false;
        if (dirty) {
          this.trim();
          this.save();
          this.scheduleSync();
        }
        if (vision.automatic) this.timer = setTimeout(() => void this.run(false), 120000);
      }
    }
  }
  private trim() {
    const index = this.records?.index;
    if (index && index.size > MAX_LOCAL)
      for (const [id] of newest(index).slice(MAX_LOCAL)) index.delete(id);
  }
  pause() {
    clearTimeout(this.timer);
    this.paused = true;
    this.scanGeneration++;
    if (this.running) {
      this.running = false;
      this.save();
      this.scheduleSync();
    }
    vision.status = 'paused';
  }
  clear() {
    const records = this.records;
    if (!records) return;
    this.pause();
    records.index.clear();
    this.retryAfter.clear();
    if (vision.sync) records.clearedAt = Date.now();
    this.save();
    this.scheduleSync(0);
  }
  async search(text: string, filter: SearchFilter, signal: AbortSignal) {
    if (!this.active() || !this.records || !vision.text || !this.records.index.size) return [];
    this.lastQuery = Date.now();
    const records = this.records;
    const [query, rows] = await Promise.all([embed(text), this.pictures()]);
    if (signal.aborted || !this.active() || this.records !== records) return [];
    return rank(rows, this.records.index, query, filter, sensitivities[vision.sensitivity]);
  }
  async similar(source: File | Picture, filter: SearchFilter, signal: AbortSignal) {
    if (!this.active() || !this.records || !this.records.index.size) return [];
    this.lastQuery = Date.now();
    const records = this.records;
    const sourceKey = 'key' in source ? source.key : null;
    const vector = sourceKey ? records.index.get(sourceKey)?.data : null;
    let query: Float32Array | null;
    if (vector) {
      const norm = Math.hypot(...vector);
      if (!norm) return [];
      query = Float32Array.from(vector, (value) => value / norm);
    } else {
      if ('key' in source || !vision.image || source.size > 12 * 1024 * 1024) return [];
      query = await embed(new Uint8Array(await source.arrayBuffer()));
      if (!query) throw new Error('Unsupported picture');
    }
    const rows = await this.pictures();
    if (signal.aborted || !this.active() || this.records !== records) return [];
    const threshold = { broad: 0.45, balanced: 0.55, strict: 0.7 }[vision.sensitivity];
    return rank(rows, records.index, query, filter, threshold).filter(
      (row) => row.key !== sourceKey
    );
  }
  stop() {
    this.enabledGeneration++;
    this.scanGeneration++;
    this.download?.abort();
    this.download = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    clearTimeout(this.timer);
    clearTimeout(this.syncTimer);
    this.syncing = undefined;
    this.syncAgain = false;
    stopEncoder();
    if (this.running) this.save();
    this.running = false;
    this.paused = false;
    this.records?.close();
    this.records = undefined;
    this.retryAfter.clear();
    this.cached = undefined;
    this.scan = undefined;
  }
}

export function startImageSearch(
  core: CoreClient,
  user: string,
  rooms: () => readonly RoomListItemView[]
) {
  const stopOcr = startOcrSearch(core, user, rooms);
  const service = new ImageSearch(core, user, rooms);
  current = service;
  service.start();
  return () => {
    stopOcr();
    service.stop();
    if (current === service) {
      current = undefined;
      Object.assign(vision, fresh());
    }
  };
}
export function imageSearch() {
  return current;
}
