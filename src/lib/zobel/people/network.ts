import type { GroupMemberView, RoomListItemView } from '#src/generated/protocol';

/**
 * The accounts bridges make for people on other networks, by how their names begin: mautrix's
 * bridges' defaults (`@whatsapp_4915…:server`). The core only knows a chat's bridge where its
 * state happened to come along, as sliding sync does not ask for it.
 */
const GHOSTS: readonly (readonly [prefix: string, network: string])[] = [
  ['whatsapp', 'WhatsApp'],
  ['signal', 'Signal'],
  ['telegram', 'Telegram'],
  ['discord', 'Discord'],
  ['instagram', 'Instagram'],
  ['facebook', 'Messenger'],
  ['messenger', 'Messenger'],
  ['meta', 'Meta'],
  ['gmessages', 'Google Messages'],
  ['googlechat', 'Google Chat'],
  ['imessage', 'iMessage'],
  ['slack', 'Slack'],
  ['twitter', 'X'],
  ['linkedin', 'LinkedIn'],
  ['bluesky', 'Bluesky'],
];

type Chat = Pick<RoomListItemView, 'bridge' | 'group_members' | 'direct_targets'>;

function ghostNetwork(userId: string): string | undefined {
  const name = userId.slice(1).toLowerCase();
  return GHOSTS.find(([prefix]) => name.startsWith(`${prefix}_`))?.[1];
}

function isBot(member: GroupMemberView): boolean {
  return /bot:/i.test(member.user_id);
}

/** The people in a chat besides the reader, without the bots of bridges. */
export function peopleIn(room: Chat): GroupMemberView[] {
  return room.group_members.filter((member) => !isBot(member));
}

/** The network a chat goes over: a bridge's, or Matrix itself. */
export function networkName(room: Chat): string {
  if (room.bridge) return room.bridge.network;
  const users = [...room.direct_targets, ...room.group_members.map((member) => member.user_id)];
  for (const user of users) {
    const network = ghostNetwork(user);
    if (network) return network;
  }
  return 'Matrix';
}
