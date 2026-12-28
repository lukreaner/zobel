import {
  activeRule,
  blocked,
  repeatedCallMuted,
  type Override,
  type Rule,
} from '#lib/notifications/quiet.js';
import type { RoomListItemView } from '#src/generated/protocol';
import { networkName } from '../people/network.js';
import { personOf } from '../people/people.svelte.js';
import { agenda, type Quiet } from './books.svelte.js';

type Expanded = Rule & { profile: Quiet };
export const quietState = $state<{ now: number; rules: Expanded[]; override: Override }>({
  now: Date.now(),
  rules: [],
  override: null,
});

export function profiles() {
  return agenda
    .entries()
    .flatMap(({ id, value }) => (value.type === 'quiet' ? [{ id, profile: value }] : []));
}

export function overrides(): Override {
  const focus = agenda.get('focus');
  if (focus?.type !== 'focus') return null;
  // Removing the selected profile on a second device restores the schedule.
  if (focus.id && agenda.get(focus.id)?.type !== 'quiet') return null;
  return { id: focus.id, until: focus.until };
}

export function needsRooms({ profile }: { profile: Quiet }) {
  return Boolean(
    profile.networks.length || profile.direct || profile.allowed.length || profile.muted.length
  );
}

export function rulesFor(
  rooms: readonly RoomListItemView[],
  spaces: (id: string) => readonly string[],
  settings = profiles()
): Expanded[] {
  /* eslint-disable svelte/prefer-svelte-reactivity -- temporary sets while resolving a snapshot */
  const rules = settings.map(({ id, profile }) => {
    const allowed = new Set(profile.allowed);
    for (const id of profile.allowed)
      for (const room of personOf(id)?.rooms ?? []) allowed.add(room);
    return {
      id,
      profile,
      allowed,
      muted: new Set(profile.muted),
      networks: new Set(profile.networks),
    };
  });
  /* eslint-enable svelte/prefer-svelte-reactivity */
  const scoped = rules.filter(needsRooms);
  if (scoped.length) {
    const needNetworks = scoped.some((rule) => rule.networks.size);
    const needSpaces = scoped.some(({ profile }) => profile.muted.length || profile.allowed.length);
    for (const room of rooms) {
      const roomId = room.room_id;
      const parents = needSpaces ? spaces(roomId) : [];
      const network = needNetworks ? networkName(room) : '';
      for (const rule of scoped) {
        if (rule.networks.has(network) || parents.some((id) => rule.profile.muted.includes(id)))
          rule.muted.add(roomId);
        if (
          (room.is_direct && rule.profile.direct) ||
          parents.some((id) => rule.profile.allowed.includes(id))
        )
          rule.allowed.add(roomId);
      }
    }
  }
  // RoomList is in recency order. A new message must not reorder the stored policy.
  return rules.map(({ id, profile, allowed, muted }) => ({
    id,
    profile,
    targeted: Boolean(profile.networks.length || profile.muted.length),
    blocked: [...muted].sort(),
    allowed: [...allowed].sort(),
  }));
}

const current = $derived(activeRule(quietState.rules, quietState.override, quietState.now));
export function active(now?: number) {
  return now === undefined ? current : activeRule(quietState.rules, quietState.override, now);
}

export function silent(room: string, direct: boolean, mention: boolean) {
  return blocked(active(Date.now()), room, direct, mention);
}

// RoomNav calls this for every row, including when a single preview changes.
const hidden = $derived(
  current?.profile.hide
    ? {
        targeted: current.targeted,
        blocked: new Set(current.blocked),
        allowed: new Set(current.allowed),
      }
    : null
);
export function hiddenRoom(room: string): boolean {
  return Boolean(
    hidden && !hidden.allowed.has(room) && (!hidden.targeted || hidden.blocked.has(room))
  );
}

const calls: Parameters<typeof repeatedCallMuted>[0] = [];
export function silenceCall(room: string, sender: string, event: string, now = Date.now()) {
  const rule = active(now);
  if (!rule || !blocked(rule, room, false, false, true)) return false;
  if (!rule.profile.repeat || !sender) return true;
  return repeatedCallMuted(calls, JSON.stringify([agenda.owner, rule.id, sender]), event, now);
}

export function activate(id: string, minutes: number) {
  const now = Date.now();
  agenda.put('focus', { type: 'focus', id, until: now + minutes * 60000 });
  quietState.now = now;
}
