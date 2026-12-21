/** Which chats the widget on Android's home screen shows, and what of them. */
import type { RoomListItemView } from '#src/generated/protocol';
import type { RoomUnread } from '#lib/rooms/unread.js';
import type { WidgetChats } from '#lib/settings/definitions.js';

/** As many as the plugin keeps (`WidgetStore.LIMIT`). */
export const WIDGET_LIMIT = 20;

export interface WidgetRow {
  roomId: string;
  name: string;
  said: string;
  time: number;
  unread: number;
  /** A picture's key, empty for the first letter of the name on `color`. */
  avatar: string;
  color: string;
}

export interface WidgetView {
  show: WidgetChats;
  /** Whether rows say what was written. */
  previews: boolean;
  unreadFor: RoomUnread;
  /** Chats the reader put away: the archive, low priority, put off. */
  hidden: (room: RoomListItemView) => boolean;
  said: (room: RoomListItemView) => string;
  avatarOf: (room: RoomListItemView) => string | null;
}

/** A file's name for a picture: its address, hashed, as the plugin takes nothing else. */
export function avatarKey(url: string): string {
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;
  for (let index = 0; index < url.length; index += 1) {
    const code = url.charCodeAt(index);
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }
  return (first >>> 0).toString(36) + (second >>> 0).toString(36);
}

const COLORS = ['#B8A9F0', '#A9D8F0', '#A8EDC0', '#F0D7A9', '#F0A9BA', '#A9EFE2', '#E3EBA9'];

function colorOf(roomId: string): string {
  let sum = 0;
  for (const letter of roomId) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return COLORS[sum % COLORS.length];
}

export function widgetRows(rooms: readonly RoomListItemView[], view: WidgetView): WidgetRow[] {
  const newest = (room: RoomListItemView): number => room.latest_event?.timestamp ?? 0;
  return rooms
    .filter(
      (room) =>
        room.state === 'joined' &&
        !['space', 'calendar', 'policy'].includes(room.room_kind ?? 'text') &&
        (view.show !== 'favourites' || room.tags.includes('favourite')) &&
        (view.show !== 'unread' || view.unreadFor(room).unread > 0) &&
        (view.show === 'favourites' || !view.hidden(room))
    )
    .sort((a, b) => newest(b) - newest(a))
    .slice(0, WIDGET_LIMIT)
    .map((room) => {
      const url = view.avatarOf(room);
      return {
        roomId: room.room_id,
        name: room.display_name,
        said: view.previews ? view.said(room) : '',
        time: newest(room),
        unread: view.unreadFor(room).unread,
        avatar: url === null ? '' : avatarKey(url),
        color: colorOf(room.room_id),
      };
    });
}
