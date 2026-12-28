import type { RoomAttachmentKind } from '#src/generated/protocol';

import type { CoreClient } from '#lib/core/client.svelte.js';
import type { AttachmentScope, AttachmentSource } from '#lib/zobel/people/attachment-scope.js';

import { attachmentKey, isAttachmentOf, type RoomAttachmentOf } from './room-attachments';

const PAGE_SIZE = 30;

interface Stream<K extends RoomAttachmentKind> extends AttachmentSource {
  cursor: string | null;
  done: boolean;
  buffered: RoomAttachmentOf<K>[];
}

export class RoomAttachmentsPager<K extends RoomAttachmentKind> {
  items = $state.raw<RoomAttachmentOf<K>[]>([]);
  loading = $state(true);
  failed = $state(false);
  exhausted = $state(false);

  #roomId: string | null = null;
  #streams: Stream<K>[] = [];
  #generation = 0;
  #scope: AttachmentScope | undefined;

  constructor(
    private readonly core: CoreClient,
    readonly kind: K
  ) {}

  sync(roomId: string, scope?: AttachmentScope): void {
    const chats = scope?.chats() ?? [];
    const sources = chats.some((room) => room.id === roomId)
      ? chats
      : [{ id: roomId, network: '' }];
    if (
      this.#roomId === roomId &&
      sources.length === this.#streams.length &&
      sources.every(
        ({ id, network }, i) => this.#streams[i].id === id && this.#streams[i].network === network
      )
    )
      return;
    this.#roomId = roomId;
    this.#scope = scope;
    this.#streams = sources.map((source) => ({
      ...source,
      cursor: null,
      done: false,
      buffered: [],
    }));
    this.#generation += 1;
    this.items = [];
    this.exhausted = false;
    void this.#load();
  }

  // The viewer may outlive this panel. Capture the original event-to-room mapping.
  jumper(onJump: (eventId: string) => void): (eventId: string) => void {
    const scope = this.#scope;
    if (!scope || this.#streams.length < 2) return onJump;
    const items = this.items;
    const active = this.#roomId;
    return (eventId) => {
      const room = items.find((item) => item.event_id === eventId)?.fromChat?.id;
      if (room && room !== active) scope.jump(room, eventId);
      else onJump(eventId);
    };
  }

  loadMore(): void {
    if (this.loading || this.failed || this.exhausted) return;
    void this.#load();
  }

  retry(): void {
    if (this.#roomId === null || this.loading) return;
    void this.#load();
  }

  dispose(): void {
    this.#generation += 1;
    this.#roomId = null;
  }

  async #load(): Promise<void> {
    const generation = this.#generation;
    const kind = this.kind;
    this.loading = true;
    this.failed = false;
    try {
      // Stage the results before advancing any cursor. If one fails, a retry loses nothing.
      const pages = await Promise.all(
        this.#streams
          .filter((stream) => !stream.done && stream.buffered.length === 0)
          .map(async (stream) => ({
            stream,
            page: await this.core.rpc.rooms.attachments({
              room_id: stream.id,
              kind,
              limit: PAGE_SIZE,
              from: stream.cursor,
            }),
          }))
      );
      if (generation !== this.#generation) return;
      for (const { stream, page } of pages) {
        const items = page.items.filter((item) => isAttachmentOf(kind, item));
        stream.buffered =
          this.#streams.length < 2
            ? items
            : items.map((item) => ({
                ...item,
                fromChat: { id: stream.id, network: stream.network },
              }));
        stream.done = page.next_batch === null || page.next_batch === stream.cursor;
        stream.cursor = page.next_batch;
      }

      // Merge newest first. Stop when one room needs another page, otherwise
      // the next fetch could insert newer rows above the user's scroll position.
      const next = [...this.items];
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- temporary lookup for this page
      const loaded = new Set(next.map(attachmentKey));
      while (this.#streams.every((stream) => stream.done || stream.buffered.length > 0)) {
        const newest = this.#streams.reduce((best, stream) =>
          (stream.buffered[0]?.timestamp ?? -Infinity) > (best.buffered[0]?.timestamp ?? -Infinity)
            ? stream
            : best
        );
        const item = newest.buffered.shift();
        if (!item) break;
        const key = attachmentKey(item);
        if (!loaded.has(key)) next.push(item);
        loaded.add(key);
      }
      this.items = next;
      this.exhausted = this.#streams.every((stream) => stream.done && stream.buffered.length === 0);
    } catch (error) {
      console.debug('[sable room] attachments unavailable', error);
      if (generation === this.#generation) this.failed = true;
    } finally {
      if (generation === this.#generation) this.loading = false;
    }
  }
}
