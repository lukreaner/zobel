/**
 * The other chats of the person whose chat is open: their messages for the open one's list
 * (merge.ts), loaded back as far as that goes, and read along with it.
 */
import { createContext, untrack } from 'svelte';

import type { RoomListItemView } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import type { PersonaStore } from '#lib/personas/personas.svelte.js';
import type { RoomList } from '#lib/rooms/room-list.svelte.js';
import { RoomTimeline } from '#lib/rooms/timeline.svelte.js';
import { usesManualReadReceipts } from '#lib/zobel/manual-read-receipts.svelte.js';
import { oldestOf, type OtherHistory } from '#lib/zobel/people/merge.js';
import { personOf } from '#lib/zobel/people/people.svelte.js';

import { Conversation } from '../../room/conversation/conversation.svelte.js';

export interface OtherChat {
  roomId: string;
  timeline: RoomTimeline;
  conversation: Conversation;
}

interface PersonChatDeps {
  core: CoreClient;
  personas: PersonaStore;
  rooms: RoomList;
  roomId: () => string;
  timeline: Pick<
    RoomTimeline,
    'items' | 'backwardPagination' | 'reachesLatest' | 'mode' | 'hasSnapshot'
  >;
}

const PAGE = 25;

export class PersonChat {
  readonly #deps: PersonChatDeps;
  others = $state.raw<readonly OtherChat[]>([]);

  constructor(deps: PersonChatDeps) {
    this.#deps = deps;
    // Starts and stops the others' histories as chats are joined or taken apart.
    const ids = $derived(
      this.chats
        .map((room) => room.room_id)
        .filter((id) => id !== deps.roomId())
        .join('\n')
    );
    $effect(() => {
      const wanted = ids === '' ? [] : ids.split('\n');
      const { core, personas, rooms } = deps;
      const others = untrack(() =>
        wanted.map((roomId): OtherChat => {
          const timeline = new RoomTimeline(core);
          const conversation = new Conversation({
            core,
            personas,
            timeline,
            roomId: () => roomId,
            encrypted: () => rooms.byId(roomId)?.encrypted ?? null,
          });
          void timeline.start(roomId);
          return { roomId, timeline, conversation };
        })
      );
      this.others = others;
      return () => {
        this.others = [];
        for (const { timeline } of others) void timeline.stop();
      };
    });
    // Loads the others back as far as the open chat is.
    $effect(() => {
      if (!this.#merges) return;
      const until = this.#ownComplete ? null : oldestOf(deps.timeline.items);
      for (const { timeline } of this.others) {
        if (timeline.error !== null || !timeline.hasSnapshot) continue;
        if (timeline.backwardPagination !== 'idle') continue;
        if (until !== null && oldestOf(timeline.items) > until)
          untrack(() => {
            load(timeline);
          });
      }
    });
    $effect(() => {
      for (const { conversation } of this.others) conversation.fetchMissingReplyDetails();
    });
  }

  /** The person's chats, the open one among them, or none for a chat that is not joined. */
  get chats(): RoomListItemView[] {
    const person = personOf(this.#deps.roomId());
    if (!person) return [];
    const rooms = person.rooms.flatMap((id) => this.#deps.rooms.byId(id) ?? []);
    const joined = rooms.filter((room) => room.state === 'joined');
    return joined.length < 2 ? [] : joined;
  }

  get #ownComplete(): boolean {
    return this.#deps.timeline.backwardPagination === 'end';
  }

  /** Not while the list shows a stretch of the past around one message. */
  get #merges(): boolean {
    const { timeline } = this.#deps;
    return this.others.length > 0 && timeline.hasSnapshot && timeline.reachesLatest;
  }

  get histories(): OtherHistory[] {
    if (!this.#merges) return [];
    return this.others.map(({ roomId, timeline }) => ({
      roomId,
      items: timeline.items,
      foldDuplicates: personOf(this.#deps.roomId())?.foldDuplicates,
      // One that does not load must not keep the rest away.
      complete: timeline.backwardPagination === 'end' || timeline.error !== null,
    }));
  }

  /** At the top of the open chat's history the others may go back further. */
  loadOlder = (): void => {
    if (!this.#merges || !this.#ownComplete) return;
    const waiting = this.others
      .map(({ timeline }) => timeline)
      .filter((timeline) => timeline.backwardPagination === 'idle' && timeline.error === null);
    if (this.others.some(({ timeline }) => timeline.backwardPagination === 'loading')) return;
    // The one that ends latest holds the others back.
    const next = waiting.sort((a, b) => oldestOf(b.items) - oldestOf(a.items)).at(0);
    if (next) load(next);
  };

  messages(roomId: string) {
    return roomId === this.#deps.roomId()
      ? this.#deps.timeline.items
      : (this.other(roomId)?.timeline.items ?? []);
  }

  other(roomId: string): OtherChat | undefined {
    return this.others.find((entry) => entry.roomId === roomId);
  }

  /** Marks the others read as well: their messages are on the screen with the open chat's. */
  markRead = (byHand: boolean): void => {
    for (const { roomId } of this.others) {
      const room = this.#deps.rooms.byId(roomId);
      if (!room || this.#deps.rooms.badgeUnreadFor(room).unread === 0) continue;
      if (!byHand && usesManualReadReceipts(roomId)) continue;
      void this.#deps.core.rpc.timeline
        .markRead({
          room_id: roomId,
          event_id: null,
          thread_root: null,
          subscription: null,
          fully_read: true,
        })
        .catch((error: unknown) => {
          console.debug('[zobel] a joined chat could not be marked read', error);
        });
    }
  };

  get unread(): boolean {
    return this.others.some(({ roomId }) => {
      const room = this.#deps.rooms.byId(roomId);
      return room !== undefined && this.#deps.rooms.badgeUnreadFor(room).unread > 0;
    });
  }
}

function load(timeline: RoomTimeline): void {
  void timeline.paginateBackward(PAGE).catch((error: unknown) => {
    console.debug('[zobel] a joined chat could not be loaded further back', error);
  });
}

export const [usePersonChat, providePersonChat, hasPersonChat] = createContext<PersonChat>();

/** A reply begun on a message of another chat, for that chat once it is open. */
export const replyElsewhere = $state<{ roomId: string | null; eventId: string | null }>({
  roomId: null,
  eventId: null,
});
