import { tick } from 'svelte';

import { goto } from '$app/navigation';
import { page } from '$app/state';

import { clearDraft, injectDraft, readDraft } from '#lib/composer/composer-drafts.svelte.js';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { roomSectionPath } from '#lib/rooms/permalink.js';
import { findRoomByPathId, type RoomList } from '#lib/rooms/room-list.svelte.js';

import { replyElsewhere } from './person-chat.svelte.js';

/**
 * Opens another chat of the same person in place of the open one, to write there. What was
 * begun comes along, unless something is begun there already.
 */
export async function switchNetwork(
  core: CoreClient,
  rooms: RoomList,
  roomId: string,
  replyTo: string | null = null
): Promise<void> {
  const account = core.session?.account_id ?? '';
  const from = findRoomByPathId(rooms.rooms, page.params.roomId)?.room_id ?? null;
  const draft = from === null ? undefined : readDraft(from, account);
  const written = draft !== undefined && (draft.doc !== null || draft.staged.length > 0);
  const taken = from !== null && written && !readDraft(roomId, account);
  if (taken) injectDraft(roomId, draft, account);
  replyElsewhere.roomId = replyTo === null ? null : roomId;
  replyElsewhere.eventId = replyTo;
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath() resolves the route itself
  await goto(roomSectionPath(rooms.rooms, roomId), {
    replace: true,
    state: $state.snapshot(page.state),
  });
  // Only now: the message field keeps what stands in it once more when it leaves a chat.
  if (taken) {
    await tick();
    clearDraft(from, account);
  }
}
